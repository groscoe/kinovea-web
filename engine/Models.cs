// SPDX-License-Identifier: GPL-2.0-only
using System;
using System.Runtime.InteropServices.JavaScript;

public static partial class Engine
{
    // Scale every component by the same amount as the template, independent
    // of subsequent joint edits. The native XML uses an 800 by 600 reference.
    [JSExport]
    public static double ModelRatio(double[] p,double target)
    {
        if(p.Length<2 || p.Length%2!=0)return 1;
        double x0=p[0],x1=p[0],y0=p[1],y1=p[1];
        for(int i=2;i<p.Length;i+=2){
            x0=Math.Min(x0,p[i]);x1=Math.Max(x1,p[i]);
            y0=Math.Min(y0,p[i+1]);y1=Math.Max(y1,p[i+1]);
        }
        return target/Math.Max(1,Math.Max(x1-x0,y1-y0));
    }

    [JSExport]
    public static double[] ModelPlacement(double[] p,double x,double y,double size,double width,double height)
    {
        if(p.Length<2 || p.Length%2!=0)return Array.Empty<double>();
        double scale=ModelRatio(p,size);
        var result=new double[p.Length];
        for(int axis=0;axis<=1;axis++){
            double lower=p[axis],upper=p[axis];
            for(int i=axis+2;i<p.Length;i+=2){
                lower=Math.Min(lower,p[i]);upper=Math.Max(upper,p[i]);
            }
            double span=(upper-lower)*scale;
            double bound=axis==0?width:height,center=axis==0?x:y;
            if(bound>0&&bound>=span)center=Math.Clamp(center,span/2,bound-span/2);
            for(int i=axis;i<p.Length;i+=2)result[i]=center+(p[i]-(lower+upper)/2)*scale;
        }
        return result;
    }

    // A segment handle can move freely or slide. When an opposite segment
    // and symmetry axis are present, reflect both endpoints in that axis.
    [JSExport]
    public static double[] MoveSegment(double[] p,double[] handles,int axis,double dx,double dy)
    {
        if(handles.Length!=2&&handles.Length!=6)return p;
        foreach(double i in handles)if(i<0||i>=p.Length/2)return p;
        for(int k=0;k<2;k++){
            int a=2*(int)handles[k];
            if(axis!=1)p[a]+=dx;
            if(axis!=2)p[a+1]+=dy;
            if(handles.Length==6){
                int b=2*(int)handles[k+2],center=2*(int)handles[k+4];
                p[b]=2*p[center]-p[a];p[b+1]=p[a+1];
            }
        }
        return p;
    }

    // GenericPosture.DrawPolylines uses Graphics.DrawCurve's default
    // cardinal spline. Sample the same path for hit testing and drawing.
    [JSExport]
    public static double[] CardinalPath(double[] p,int steps)
    {
        int n=p.Length/2;
        if(n<2||n>256||steps<1||steps>256)return Array.Empty<double>();
        var path=new double[2*((n-1)*steps+1)];
        for(int i=0;i<n-1;i++){
            for(int j=0;j<steps;j++){
                double t=(double)j/steps,u=1-t;
                for(int axis=0;axis<=1;axis++){
                    double a=p[2*Math.Max(0,i-1)+axis],b=p[2*i+axis];
                    double c=p[2*(i+1)+axis],d=p[2*Math.Min(n-1,i+2)+axis];
                    path[2*(i*steps+j)+axis]=u*u*(1+2*t)*b + t*t*(1+2*u)*c +
                        .5*t*u*(u*(c-a)-t*(d-b));
                }
            }
        }
        path[^2]=p[^2];path[^1]=p[^1];
        return path;
    }
}
