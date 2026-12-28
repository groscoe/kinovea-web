// SPDX-License-Identifier: LGPL-2.1-or-later
// One single-threaded instance per video worker. The only input is a File
// selected by the user. No filesystem, URLs or network protocols are opened.
#include <emscripten.h>
#include <errno.h>
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <libavutil/display.h>
#include <libavutil/imgutils.h>
#include <libavformat/avformat.h>
#include <libavcodec/avcodec.h>
#include <libswscale/swscale.h>

#define API EMSCRIPTEN_KEEPALIVE
#define MAX_PIXELS (36 * 1024 * 1024)
#define MAX_PACKETS 750000
static AVFormatContext *format;
static AVCodecContext *decoder;
static AVStream *stream;
static AVPacket *pkt;
static AVFrame *frame;
static struct SwsContext *scaler;
static uint8_t *rgba;
static int64_t cursor, size, origin;
static double current=-1, duration, rate, step, rotation;
static double *stamps;
static int draining, width, height, length;

EM_JS(int, read_slice, (uint8_t *dst, double offset, int length), {
    const chunk = Module["reader"].readAsArrayBuffer(Module["source"].slice(offset,offset+length));
    HEAPU8.set(new Uint8Array(chunk),dst);
    return chunk.byteLength;
});
static int read_input(void *opaque, uint8_t *buffer, int count) {
    if (cursor>=size) return AVERROR_EOF;
    int got=read_slice(buffer,(double)cursor,(int)FFMIN((int64_t)count,size-cursor));
    if (got<=0) return AVERROR(EIO);
    cursor+=got;
    return got;
}
static int64_t seek_input(void *opaque, int64_t delta, int mode) {
    if (mode&AVSEEK_SIZE) return size;
    mode &= ~AVSEEK_FORCE;
    if (mode!=SEEK_CUR && mode!=SEEK_END && mode!=SEEK_SET) return AVERROR(EINVAL);
    int64_t base=mode==SEEK_CUR ? cursor : mode==SEEK_END ? size : 0;
    if (delta < -base || delta > size-base) return AVERROR(EINVAL);
    return cursor=base+delta;
}
static int seek_to(double t) {
    // Container seek indexes are often in decode order. Request preroll
    // so leading pictures around an open HEVC GOP still have references.
    double start=FFMAX(0,t-FFMAX(.12,8/rate));
    int64_t target=origin+llround(start/step);
    if (av_seek_frame(format,stream->index,target,AVSEEK_FLAG_BACKWARD)<0) {
        if (av_seek_frame(format,stream->index,origin,AVSEEK_FLAG_BACKWARD)<0) return -1;
    }
    avcodec_flush_buffers(decoder);
    av_packet_unref(pkt);
    draining=0;current=-1;
    return 0;
}
static int order(const void *a,const void *b) {
    const double d=*(const double *)a-*(const double *)b;
    return (d>0)-(d<0);
}
// Some containers have no useful nominal frame rate. Retain the packet
// presentation times for small local files when no MP4 index was available.
static void index_packets(void) {
    if (size>256LL*1024*1024 || !(format->pb->seekable & AVIO_SEEKABLE_NORMAL)) return;
    int capacity=4096,n=0;
    stamps=av_malloc_array(capacity,sizeof(*stamps));
    if (!stamps) return;
    while(av_read_frame(format,pkt)>=0){
        if(pkt->stream_index==stream->index && !(pkt->flags & AV_PKT_FLAG_DISCARD)){
            if(pkt->pts==AV_NOPTS_VALUE || n>=MAX_PACKETS){n=0;av_packet_unref(pkt);break;}
            if(n==capacity){
                capacity*=2;
                if(av_reallocp_array(&stamps,capacity,sizeof(*stamps))<0){n=0;av_packet_unref(pkt);break;}
            }
            stamps[n++]=(pkt->pts-origin)*step;
        }
        av_packet_unref(pkt);
    }
    if(n>1){
        qsort(stamps,n,sizeof(*stamps),order);
        if(fabs(stamps[0])>0.002 || (duration>0 && fabs(stamps[n-1]-duration)>FFMAX(.5,3/rate)))n=0;
        for(int i=1;i<n;i++)if(stamps[i]<=stamps[i-1]){n=0;break;}
    }
    if(n>1)length=n;
    else av_freep(&stamps);
    seek_to(0);
}
API int open_video(double bytes, int limit, int want_index) {
    av_log_set_level(AV_LOG_ERROR);
    if (bytes<=0 || bytes>9007199254740991.0) return -1;
    size=(int64_t)bytes;
    format=avformat_alloc_context();
    uint8_t *input=av_malloc(256*1024);
    if(!format || !input) return -2;
    format->pb=avio_alloc_context(input,256*1024,0,NULL,read_input,NULL,seek_input);
    if(!format->pb)return -2;
    format->flags|=AVFMT_FLAG_CUSTOM_IO;
    format->probesize=4*1024*1024;
    format->max_analyze_duration=3*AV_TIME_BASE;
    if(avformat_open_input(&format,NULL,NULL,NULL)<0 || avformat_find_stream_info(format,NULL)<0) return -3;
    const AVCodec *codec=NULL;
    int i=av_find_best_stream(format,AVMEDIA_TYPE_VIDEO,-1,-1,&codec,0);
    if(i<0 || !codec) return -4;
    stream=format->streams[i];
    const AVCodecParameters *params=stream->codecpar;
    if(params->width<=0 || params->height<=0 || (int64_t)params->width*params->height>MAX_PIXELS) return -5;
    decoder=avcodec_alloc_context3(codec);
    if(!decoder || avcodec_parameters_to_context(decoder,params)<0)return -2;
    decoder->thread_count=1;
    decoder->max_pixels=MAX_PIXELS;
    decoder->pkt_timebase=stream->time_base;
    if(avcodec_open2(decoder,codec,NULL)<0)return -4;
    pkt=av_packet_alloc();
    frame=av_frame_alloc();
    if(!pkt || !frame)return -2;
    const AVPacketSideData *mat=av_packet_side_data_get(params->coded_side_data,params->nb_coded_side_data,AV_PKT_DATA_DISPLAYMATRIX);
    if(mat && mat->size>=9*sizeof(int32_t)){
        double degrees=-av_display_rotation_get((int32_t *)mat->data);
        if(isfinite(degrees))rotation=((int)llround(degrees/90.0)*90+360)%360;
    }
    double scale=FFMIN(1,(double)limit/FFMAX(params->width,params->height));
    width=FFMAX(1,(int)lround(params->width*scale));
    height=FFMAX(1,(int)lround(params->height*scale));
    rgba=av_malloc((size_t)(width*height*4)+AV_INPUT_BUFFER_PADDING_SIZE);
    if(!rgba)return -2;
    step=av_q2d(stream->time_base);
    if(!isfinite(step)||step<=0)return -6;
    origin=stream->start_time!=AV_NOPTS_VALUE?stream->start_time:0;
    if(stream->duration>0)duration=stream->duration*step;
    else if(format->duration>0)duration=(double)format->duration/AV_TIME_BASE;
    rate=av_q2d(av_guess_frame_rate(format,stream,NULL));
    if(!isfinite(rate)||rate<0.1||rate>10000)rate=30;
    if(want_index)index_packets();
    if(duration<=0 && length>1)duration=stamps[length-1]+1/rate;
    if(duration<=0 && stream->nb_frames>0)duration=stream->nb_frames/rate;
    if(duration<=0 || !isfinite(duration))return -6;
    return 0;
}
API double video_info(int item) {
    switch (item) {
        case 0:return stream->codecpar->width;
        case 1:return stream->codecpar->height;
        case 2:return width;
        case 3:return height;
        case 4:return rotation;
        case 5:return rate;
        case 6:return duration;
        case 7:return length;
        case 8:return step;
        case 9:return (double)origin;
        case 10:return current;
        default:return 0;
    }
}
API double *video_times(void){return stamps;}
API uint8_t *video_rgba(void){return rgba;}
static int next_frame(void) {
    for(;;){
        int status=avcodec_receive_frame(decoder,frame);
        if(status==0)return 1;
        if(status==AVERROR_EOF || draining)return 0;
        if(status!=AVERROR(EAGAIN))return -1;
        do {
            av_packet_unref(pkt);
            if(av_read_frame(format,pkt)<0){draining=1;break;}
        }while(pkt->stream_index!=stream->index);
        status=avcodec_send_packet(decoder,draining?NULL:pkt);
        av_packet_unref(pkt);
        if(status<0 && status!=AVERROR_EOF)return -1;
    }
}
// Decode from a preceding sync point, keeping the decoder warm for stepping.
// Never equate decode order with the display order of a B-frame stream.
API int read_video(double target, double tolerance) {
    if(!isfinite(target)||target<0)return -1;
    if(current>=0 && fabs(current-target)<.000001)return 0;
    if(current>target+.000001 || (current>=0?target-current:target)>FFMAX(1.5,45/rate)){
        if(seek_to(target)<0 && current>target)return -1;
    }
    for(;;){
        int status=next_frame();
        if(status<0)return -1;
        if(!status)return -2;
        int64_t timestamp=frame->best_effort_timestamp;
        current=timestamp==AV_NOPTS_VALUE?(current<0?0:current+1/rate):(timestamp-origin)*step;
        if(current+FFMAX(.000002,tolerance)>=target)break;
    }
    scaler=sws_getCachedContext(scaler,frame->width,frame->height,frame->format,
                               width,height,AV_PIX_FMT_RGBA,SWS_BILINEAR,NULL,NULL,NULL);
    if(!scaler)return -3;
    uint8_t *pixels[4]={rgba,NULL,NULL,NULL};
    int stride[4]={width*4,0,0,0};
    return sws_scale(scaler,(const uint8_t * const *)frame->data,frame->linesize,0,frame->height,pixels,stride)==height?0:-3;
}

