// SPDX-License-Identifier: GPL-2.0-only
using System;
using System.Runtime.InteropServices.JavaScript;
using Kinovea.ScreenManager;

public static partial class Engine
{
    private const double Ticks = 1_000_000;
    private static readonly double[][] frameTables = {Array.Empty<double>(), Array.Empty<double>()};

    [JSExport]
    public static void IndexFrames(int deck, double[] seconds) => frameTables[deck]=seconds;

    [JSExport]
    public static int FrameNumber(int deck,double seconds,double fps,int count)
    {
        var times=frameTables[deck];
        if(times.Length==0)
            return Math.Clamp((int)Math.Round(seconds*fps),0,Math.Max(count-1,0));
        int n=Array.BinarySearch(times,seconds);
        if(n>=0) return n;
        n=~n;
        if(n>=times.Length) return times.Length-1;
        return n>0 && seconds-times[n-1] <= times[n]-seconds ? n-1 : n;
    }

    [JSExport]
    public static double FrameTime(int deck,int index,double fps)
    {
        var times=frameTables[deck];
        if(times.Length==0) return index/Math.Max(fps,0.001);
        return times[Math.Clamp(index,0,times.Length-1)];
    }

    [JSExport]
    public static double Seconds(double t, double origin, double factor) =>
        (t-origin)/Math.Max(factor,0.000001);

    [JSExport]
    public static double Sync(double master, double syncA, double syncB, double factorA, double factorB) =>
        syncB+Seconds(master,syncA,factorA)*factorB;

    [JSExport]
    public static double Fading(double t,double start,double end,double fps,int opaqueFrames,int fadingFrames)
    {
        double opaqueEnd=end+Math.Max(0,opaqueFrames-1)/fps;
        if(t>=start && t<=opaqueEnd) return 1;
        double delta=(t<start?start-t:t-opaqueEnd)*fps;
        if(delta<1e-4) return 1;
        return fadingFrames<=0?0:Math.Clamp(1-delta/fadingFrames,0,1);
    }

    [JSExport]
    public static double Cadence(double[] beats, double factor)
    {
        if(beats.Length<2 || beats[^1]<=beats[0]) return double.NaN;
        return 60*(beats.Length-1)/Seconds(beats[^1],beats[0],factor);
    }

    private static double[] Smooth(double[] data,double rate)
    {
        if(data.Length<=10 || rate<=1 || !double.IsFinite(rate)) return data;
        var results=new ButterworthFilter().FilterSamples(data,rate,24,out int best);
        return best<0?data:results[best].Data;
    }

    private static double[] Derivative(double[] data,double[] t)
    {
        var d = new double[t.Length];
        for(int i=0;i<data.Length;i++) {
            int l=Math.Max(0,i-1), r=Math.Min(i+1,t.Length-1);
            double dt=t[r]-t[l];
            if(dt<=0){d[i]=double.NaN;continue;}
            if(i==l || i==r) d[i]=(data[r]-data[l])/dt;
            else {
                // Three-point derivative, including non-uniform presentation times.
                double prev=t[i]-t[l], next=t[r]-t[i];
                d[i]=(next*(data[i]-data[l])/prev+prev*(data[r]-data[i])/next)/dt;
            }
        }
        return d;
    }

    // Input rows [video seconds, raw x, raw y]. Output rows
    // [real time, x, y, dx, dy, distance, vx, vy, speed, ax, ay, acceleration].
    [JSExport]
    public static double[] Trajectory(double[] samples, double[] matrix, double origin, double factor, bool smooth)
    {
        int n=samples.Length/3;
        if(n==0 || matrix.Length!=9) return Array.Empty<double>();
        double[] t=new double[n], x=new double[n], y=new double[n], xy=new double[2*n];
        for(int i=0;i<n;i++) {
            t[i]=Seconds(samples[3*i],origin,factor);
            xy[i*2]=samples[3*i+1]; xy[i*2+1]=samples[3*i+2];
        }
        var calibrated=Project(xy,matrix);
        for(int i=0;i<n;i++){ x[i]=calibrated[2*i]; y[i]=calibrated[2*i+1]; }
        if(smooth && n>10 && Uniform(t)) {
            double rate=(n-1)/(t[^1]-t[0]);
            x=Smooth(x,rate); y=Smooth(y,rate);
        }
        var vx=Derivative(x,t); var vy=Derivative(y,t);
        var ax=Derivative(vx,t); var ay=Derivative(vy,t);
        var distance=0.0;
        double[] result=new double[n*12];
        for(int i=0;i<n;i++) {
            int k=i*12;
            if(i>0) distance+=Distance(x[i-1],y[i-1],x[i],y[i]);
            result[k]=t[i]; result[k+1]=x[i]; result[k+2]=y[i];
            result[k+3]=x[i]-x[0]; result[k+4]=y[i]-y[0]; result[k+5]=distance;
            result[k+6]=vx[i]; result[k+7]=vy[i];
            result[k+8]=Math.Sqrt(vx[i]*vx[i]+vy[i]*vy[i]);
            result[k+9]=ax[i]; result[k+10]=ay[i];
            result[k+11]=Math.Sqrt(ax[i]*ax[i]+ay[i]*ay[i]);
        }
        return result;
    }

    // [time, angle, angular speed, angular acceleration] from unwrapped input.
    // Merge sorted time series inside their common recorded interval.
    // Interpolation is valid here. Holding a joint at either end would
    // invent measurements outside the span that was actually tracked.
    [JSExport]
    public static double[] CommonTimes(double[] a,double[] b)
    {
        if(a.Length==0||b.Length==0)return Array.Empty<double>();
        double start=Math.Max(a[0],b[0]),end=Math.Min(a[^1],b[^1]);
        if(end<start)return Array.Empty<double>();
        var merged=new double[a.Length+b.Length];
        int i=0,j=0,k=0;
        while(i<a.Length||j<b.Length){
            double t=(j==b.Length||i<a.Length&&a[i]<=b[j])?a[i++]:b[j++];
            if(t>end)break;
            if(t>=start&&(k==0||t-merged[k-1]>1e-7))merged[k++]=t;
        }
        return merged[..k];
    }

    [JSExport]
    public static double[] Angular(double[] times,double[] degrees, double origin,double factor,bool smooth)
    {
        int n=times.Length;
        if(n==0 || degrees.Length!=n) return Array.Empty<double>();
        for(int i=0;i<n;i++) {
            times[i]=Seconds(times[i],origin,factor);
            if(i>0) degrees[i]-=360*Math.Round((degrees[i]-degrees[i-1])/360);
        }
        if(smooth && n>10 && Uniform(times))
            degrees=Smooth(degrees,(n-1)/(times[^1]-times[0]));
        var v=Derivative(degrees,times); var a=Derivative(v,times);
        var result=new double[n*4];
        for(int i=0;i<n;i++) {
            int k=i*4; result[k]=times[i];result[k+1]=degrees[i];result[k+2]=v[i];result[k+3]=a[i];
        }
        return result;
    }

    [JSExport]
    public static double[] Summary(double[] times, double[] values)
    {
        if(times.Length==0 || times.Length!=values.Length) return Array.Empty<double>();
        var ticks=Array.ConvertAll(times, t=>(long)Math.Round(t*Ticks));
        var series=SpeedTimeline.Build(ticks,values,0,Ticks,1);
        return new double[]{series.Count,series.Mean,series.Minimum,series.MinimumTime,series.Maximum,series.MaximumTime};
    }

    [JSExport]
    public static double[] FitTimes(double[] pts,double frameDuration)
    {
        if(pts.Length<1) return new double[]{1,1.0/frameDuration,0};
        double start=pts[0];
        for(int i=1;i<pts.Length;i++) if(pts[i]<=pts[i-1]) return Array.Empty<double>();
        double duration=pts[^1]-start+frameDuration;
        return new double[]{pts.Length,pts.Length/duration,duration};
    }
}
