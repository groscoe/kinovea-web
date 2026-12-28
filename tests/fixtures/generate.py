"""Make 60 frames with a scannable six-bit index and known variable presentation intervals."""
import subprocess
from pathlib import Path
folder = Path(__file__).resolve().parent
cmd = ['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','rgb24','-video_size','192x96',
       '-framerate','60','-i','pipe:0','-vf','setpts=N+floor(N/3)','-fps_mode','vfr',
       '-an','-c:v','libx264','-pix_fmt','yuv420p','-g','15','-bf','3',
       '-x264-params','scenecut=0:b-adapt=0:open-gop=0','-video_track_timescale','60000',
       '-movflags','+faststart',str(folder/'index-test.mp4')]
proc = subprocess.Popen(cmd,stdin=subprocess.PIPE)
for n in range(60):
    # Six blocks across the top, least significant bit first, then a moving bar.
    blocks = b''.join(bytes([245 if (n>>i)&1 else 12])*32*3 for i in range(6))
    bar = (bytes([30,55,90])*(3*n) + bytes([255,165,35])*12 +
           bytes([30,55,90])*(180-3*n))
    proc.stdin.write(blocks*48 + bar*48)
proc.stdin.close()
if proc.wait():
    raise SystemExit('ffmpeg could not generate the H.264 test clip')
subprocess.run(['ffmpeg','-v','error','-y','-display_rotation','90','-i',str(folder/'index-test.mp4'),
                '-c','copy',str(folder/'portrait.mp4')], check=True)
subprocess.run(['ffmpeg','-v','error','-y','-i',str(folder/'index-test.mp4'),
                '-vf','setpts=N/30/TB','-r','30','-an','-c:v','mpeg4','-g','15',
                '-q:v','2',str(folder/'legacy.avi')],check=True)
