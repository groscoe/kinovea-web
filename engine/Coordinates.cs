// SPDX-License-Identifier: GPL-2.0-only
using System;
using System.Runtime.InteropServices.JavaScript;

public static partial class Engine
{
    [JSExport]
    public static double LineTurn(double[] p, int axis) =>
        axis==0 || p.Length<4 ? 0 : Math.Atan2(p[3]-p[1],p[2]-p[0])+(axis==2?Math.PI/2:0);

    // The base transform maps image pixels to the plane with the origin at
    // its bottom left and Y increasing upwards. Move the chosen origin to
    // zero in that plane, then add the independent readout offset.
    [JSExport]
    public static double[] Rebase(double[] m, double[] origin, double[] offset)
    {
        if(m.Length!=9 || origin.Length!=2 || offset.Length!=2)return Array.Empty<double>();
        var at=Project(origin,m);
        var result=(double[])m.Clone();
        for(int row=0;row<2;row++)
            for(int k=0;k<3;k++)result[row*3+k]+=(offset[row]-at[row])*m[6+k];
        return result;
    }

    // Desktop KVA stores Origin in physical grid units measured from the
    // top-left, separate from CoordinateSystem/Position in image pixels.
    [JSExport]
    public static double[] GridOrigin(double[] baseTransform, double[] point, double height, bool toPixels)
    {
        if(baseTransform.Length!=9 || point.Length!=2)return Array.Empty<double>();
        if(toPixels)return Project(new double[]{point[0],height-point[1]},Inverse(baseTransform));
        var p=Project(point,baseTransform);
        return new double[]{p[0],height-p[1]};
    }

    // A 1, 2, 5 progression keeps axis labels legible as the user zooms.
    // Return a bounded set of steps even when the camera sees the horizon.
    [JSExport]
    public static double TickSpacing(double[] m,double[] origin,double pixelInterval)
    {
        if(m.Length!=9 || origin.Length!=2 || !(pixelInterval>0))return 0;
        var x=origin[0];var y=origin[1];
        var r=Project(new double[]{x-0.5,y,x+0.5,y,x,y-0.5,x,y+0.5},m);
        double dx=Math.Sqrt(Math.Pow(r[2]-r[0],2)+Math.Pow(r[3]-r[1],2));
        double dy=Math.Sqrt(Math.Pow(r[6]-r[4],2)+Math.Pow(r[7]-r[5],2));
        double target=pixelInterval*Math.Max(dx,dy);
        if(!double.IsFinite(target)||target<=0)return 0;
        double basis=Math.Pow(10, Math.Floor(Math.Log10(target)));
        double mantissa=target/basis;
        return basis*(mantissa<=1?1:mantissa<=2?2:mantissa<=5?5:10);
    }

    [JSExport]
    public static double[] AxisTicks(double[] m,double spacing,int steps,bool vertical)
    {
        if(m.Length!=9 || steps<1 || steps>200 || !(spacing>0))return Array.Empty<double>();
        var ticks=new double[(2*steps+1)*4];
        for(int i=-steps;i<=steps;i++){
            int k=(steps+i)*4;
            ticks[k+(vertical?1:0)]=ticks[k+(vertical?3:2)]=i*spacing;
            ticks[k+(vertical?2:3)]=spacing;
        }
        return Project(ticks,Inverse(m));
    }

    [JSExport]
    public static double Slope(double[] p) => p.Length<4 || p[^2]==p[0] ? double.NaN :
        (p[^1]-p[1])/(p[^2]-p[0])*100;
}
