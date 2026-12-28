// SPDX-License-Identifier: GPL-2.0-only
using System;
using System.Drawing;
using System.Runtime.InteropServices.JavaScript;
using Kinovea.ScreenManager;

public static partial class Engine
{
    // Desktop DrawingTimeSegment uses a third handle constrained to the line.
    [JSExport]
    public static double Fraction(double[] p,double x,double y)
    {
        if(p.Length<4)return 0;
        var a=Point(p,0);var b=Point(p,2);
        if(a==b)return 0;
        var c=GeometryHelper.GetClosestPoint(a,b,new PointF((float)x,(float)y),PointLinePosition.OnSegment,0);
        return Math.Clamp(GeometryHelper.GetDistance(a,c)/GeometryHelper.GetDistance(a,b),0,1);
    }

    [JSExport]
    public static double Between(double t,double next,double fraction,double zero,double factor) =>
        Seconds(t+(next-t)*Math.Clamp(fraction,0,1),zero,factor);

    [JSExport]
    public static double Elapsed(double[] events,double time,double factor)
    {
        double total=0;
        for(int i=0;i<events.Length && events[i]<=time;i+=2)
            total+=Seconds(i+1<events.Length?Math.Min(events[i+1],time):time,events[i],factor);
        return total;
    }

    [JSExport]
    public static double[] Curve(double[] p,int steps)
    {
        if(p.Length!=6 || steps<1 || steps>2048)return Array.Empty<double>();
        var path=new double[2*(steps+1)];
        for(int i=0;i<=steps;i++){
            double q=(double)i/steps,r=1-q;
            for(int k=0;k<2;k++)path[i*2+k]=p[k]*r*r+2*q*r*p[2+k]+q*q*p[4+k];
        }
        return path;
    }

    [JSExport]
    public static double[] WeightedCenter(double[] p,double[] weights,double[] calibration)
    {
        if(weights.Length*2!=p.Length||calibration.Length!=9)return Array.Empty<double>();
        var q=Project(p,calibration);
        double x=0,y=0,w=0;
        for(int i=0;i<weights.Length;i++){
            x+=weights[i]*q[2*i];y+=weights[i]*q[2*i+1];w+=weights[i];
        }
        return w<=0?Array.Empty<double>():Project(new double[]{x/w,y/w},Inverse(calibration));
    }

    // Each row is the operation and three arguments, generated from the
    // desktop posture XML. Apply constraints first, followed by impacts in
    // document order. Preserve the original joint angles before any changes.
    private enum Constraint { Free, Vertical, Horizontal, Slide, Rotation, Distance,
        KeepAngle, Pivot, VerticalAlign, HorizontalAlign, Center, Align, Symmetry }

    [JSExport]
    public static double[] MoveJoint(double[] original,int index,double x,double y,bool snap,
        bool lockLengths,double[] rules,double[] calibration)
    {
        int count=original.Length/2;
        if(index<0 || index>=count || rules.Length%4!=0)return original;
        var p=(double[])original.Clone();
        PointF Old(int n)=>Point(original,n*2);
        PointF Now(int n)=>Point(p,n*2);
        void Set(int n,PointF value){
            if(float.IsFinite(value.X)&&float.IsFinite(value.Y)){
                p[2*n]=value.X;p[2*n+1]=value.Y;
            }
        }
        Set(index,new PointF((float)x,(float)y));
        for(int i=0;i<rules.Length;i+=4){
            var kind=(Constraint)(int)rules[i];
            int a=(int)rules[i+1],b=(int)rules[i+2],c=(int)rules[i+3];
            if(a<0 || a>=count || b<0 || b>=count || c<0 ||
                (c>=count && kind!=Constraint.Slide && kind!=Constraint.Rotation))continue;
            var point=Now(index);
            switch(kind){
                case Constraint.Vertical:Set(index,new PointF(Old(index).X,point.Y));break;
                case Constraint.Horizontal:Set(index,new PointF(point.X,Old(index).Y));break;
                case Constraint.Slide:
                    if(Now(a)!=Now(b))Set(index,GeometryHelper.GetClosestPoint(Now(a),Now(b),point,(PointLinePosition)c,10));
                    break;
                case Constraint.Rotation:
                    if(Now(a)!=Now(b)&&c>0)Set(index,GeometryHelper.GetPointAtClosestRotationStep(Now(a),Now(b),point,360/c));
                    break;
                case Constraint.Distance:
                    if((b==0||lockLengths)&&point!=Now(a)){
                        float len=GeometryHelper.GetDistance(Old(a),Old(index));
                        var child=GeometryHelper.GetPointAtDistance(Now(a),point,len);
                        Set(index,snap?GeometryHelper.GetPointAtClosestRotationStepCardinal(Now(a),child,8):child);
                    }
                    break;
                case Constraint.KeepAngle:
                    if(Old(a)!=Old(b)&&Now(a)!=Now(b)&&Old(a)!=Old(c))
                        Set(c,GeometryHelper.GetPointAtAngleAndDistance(Now(a),Now(b),
                            GeometryHelper.GetAngle(Old(a),Old(b),Old(c)),GeometryHelper.GetDistance(Old(a),Old(c))));
                    break;
                case Constraint.Pivot:
                    if(Now(a)!=Old(index)&&Now(a)!=point)
                        Set(b,GeometryHelper.Rotate(Now(a),Now(b),GeometryHelper.GetAngle(Now(a),Old(index),point)));
                    break;
                case Constraint.VerticalAlign:Set(a,new PointF(point.X,Now(a).Y));break;
                case Constraint.HorizontalAlign:Set(a,new PointF(Now(a).X,point.Y));break;
                case Constraint.Center:
                    var q=Project(new double[]{Now(b).X,Now(b).Y,Now(c).X,Now(c).Y},calibration);
                    if(q.Length==4){
                        var center=GeometryHelper.GetMiddlePoint(Point(q,0),Point(q,2));
                        Set(a,Point(Project(new double[]{center.X,center.Y},Inverse(calibration)),0));
                    }
                    break;
                case Constraint.Align:
                    Set(a,Now(b)==Now(c)?Now(b):GeometryHelper.GetClosestPoint(Now(b),Now(c),Now(a),PointLinePosition.Anywhere,10));break;
                case Constraint.Symmetry:Set(b,new PointF(2*Now(c).X-Now(a).X,Now(a).Y));break;
            }
        }
        return p;
    }

    [JSExport]
    public static double[] SampleInterval(int deck,double fps,int count,int first,int last,int amount)
    {
        if(amount<1 || amount>10000)return Array.Empty<double>();
        var result=new double[amount];
        double start=FrameTime(deck,first,fps),end=FrameTime(deck,last,fps);
        for(int i=0;i<amount;i++)
            result[i]=FrameNumber(deck,start+(end-start)*i/Math.Max(amount-1,1),fps,count);
        return result;
    }

    [JSExport]
    public static double[] ExportSequence(int deck,double fps,int count,int first,int last,
        double duration,double outputRate,double speed)
    {
        if(!(speed>0)||!(outputRate>0)||last<first)return Array.Empty<double>();
        double start=FrameTime(deck,first,fps),end=last==count-1?duration:FrameTime(deck,last+1,fps);
        double size=Math.Max(1,Math.Floor((end-start)*outputRate/speed+0.5));
        if(!double.IsFinite(size)||size>240000)return Array.Empty<double>();
        var result=new double[(int)size];
        for(int i=0;i<result.Length;i++)result[i]=Math.Clamp(FrameNumber(deck,start+i*speed/outputRate,fps,count),first,last);
        return result;
    }

    [JSExport]
    public static double[] Translated(double[] p,double[] reference,double[] current)
    {
        if(reference.Length<2||current.Length<2)return p;
        for(int i=0;i<p.Length;i++)p[i]+=reference[i%2]-current[i%2];
        return p;
    }

    [JSExport]
    public static bool Uniform(double[] times) {
        if(times.Length<3)return false;
        double delta=(times[^1]-times[0])/(times.Length-1);
        if(delta<=0)return false;
        for(int i=1;i<times.Length;i++)
            if(Math.Abs(times[i]-times[i-1]-delta)>Math.Min(.00003,delta*.01))return false;
        return true;
    }
}
