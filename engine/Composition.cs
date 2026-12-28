// SPDX-License-Identifier: GPL-2.0-only
using System;
using System.Runtime.InteropServices.JavaScript;

public static partial class Engine
{
    // A common output clock for synchronized clips. Outside the working
    // zone, retain the first or last frame as in linked interactive playback.
    [JSExport]
    public static double[] OtherFrames(double[] master,double[] a,double[] b)
    {
        // [slot, fps, count, first, last, syncTime, captureFactor]
        if(a.Length!=7 || b.Length!=7)return Array.Empty<double>();
        var frames=new double[master.Length];
        for(int i=0;i<frames.Length;i++){
            double t=FrameTime((int)a[0],(int)master[i],a[1]);
            double to=Sync(t,a[5],b[5],a[6],b[6]);
            int frame=FrameNumber((int)b[0],to,b[1],(int)b[2]);
            frames[i]=Math.Clamp(frame,(int)b[3],(int)b[4]);
        }
        return frames;
    }

    [JSExport]
    public static double[] WithPauses(double[] source,double[] keys,double rate,double hold,bool reverse)
    {
        double span=Math.Max(1,Math.Floor(rate*hold+0.5));
        double count=source.Length+span*keys.Length;
        if(!double.IsFinite(count)||count>240000)return Array.Empty<double>();
        var result=new double[(int)count];
        int k=0,i=0;
        void InsertKey(){
            Array.Fill(result,keys[k++],i,(int)span);
            i+=(int)span;
        }
        foreach(double frame in source){
            while(k<keys.Length&&keys[k]<=frame)InsertKey();
            result[i++]=frame;
        }
        while(k<keys.Length)InsertKey();
        if(reverse)Array.Reverse(result);
        return result;
    }

    // [output width, height, first x, y, w, h, second x, y, w, h].
    // Mode 0 = side by side, 1 = stacked, 2 = overlay. Even dimensions
    // also work with 4:2:0 encoders. Never stretch either video.
    [JSExport]
    public static double[] Comparison(double[] first,double[] second,int mode,int limit)
    {
        if(first.Length!=2||second.Length!=2||limit<4)return Array.Empty<double>();
        double w=first[0],h=first[1],x=second[0],y=second[1];
        if(Math.Min(Math.Min(w,h),Math.Min(x,y))<1)return Array.Empty<double>();
        if(mode==0){
            double height=Math.Max(h,y);
            w=w*height/h;x=x*height/y;h=y=height;
        }else if(mode==1){
            double width=Math.Max(w,x);
            h=h*width/w;y=y*width/x;w=x=width;
        }else{
            double s=Math.Min(w/x,h/y);
            x*=s;y*=s;
        }
        double fullW=mode==0?w+x:w,fullH=mode==1?h+y:h;
        double scale=Math.Min(1,limit/Math.Max(fullW,fullH));
        static int Even(double v)=>Math.Max(2,(int)Math.Round(v/2)*2);
        double widthA=Even(w*scale),heightA=Even(h*scale);
        double widthB=Even(x*scale),heightB=Even(y*scale);
        double outputW=Even(fullW*scale),outputH=Even(fullH*scale);
        if(mode==0)widthB=outputW-widthA;
        if(mode==1)heightB=outputH-heightA;
        return new double[]{outputW,outputH,0,0,widthA,heightA,
            mode==0?widthA:(outputW-widthB)/2,mode==1?heightA:(outputH-heightB)/2,widthB,heightB};
    }

    // Source rectangle, after image rotation and aspect correction.
    [JSExport]
    public static double[] CropArea(double[] size,double w,double h,double x,double y)
    {
        if(size.Length!=2)return Array.Empty<double>();
        w=Math.Clamp(w,0.01,1);h=Math.Clamp(h,0.01,1);
        return new double[]{Math.Round(size[0]*Math.Clamp(x-w/2,0,1-w)),
            Math.Round(size[1]*Math.Clamp(y-h/2,0,1-h)),
            Math.Max(1,Math.Round(size[0]*w)),Math.Max(1,Math.Round(size[1]*h))};
    }
}
