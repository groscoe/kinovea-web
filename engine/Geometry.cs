// SPDX-License-Identifier: GPL-2.0-only
using System;
using System.Drawing;
using System.Runtime.InteropServices.JavaScript;
using System.Runtime.Versioning;
using Kinovea.ScreenManager;

// Shape geometry is stored in original image pixels. Calibration is a row-major
// projective transform to a right-handed coordinate system (positive Y up).
[SupportedOSPlatform("browser")]
public static partial class Engine
{
    public static void Main() {}
    private const double Epsilon = 1e-10;
    private static PointF Point(double[] a, int i) => new((float)a[i], (float)a[i + 1]);

    [JSExport]
    public static double Distance(double x, double y, double a, double b) =>
        GeometryHelper.GetDistance(new PointF((float)x, (float)y), new PointF((float)a, (float)b));

    [JSExport]
    public static double[] Scale(double[] line, double size, double ox, double oy, double turn)
    {
        if (line.Length < 4 || !(size > 0)) return Array.Empty<double>();
        double dx = line[2]-line[0], dy = line[3]-line[1];
        double len = Distance(line[0], line[1], line[2], line[3]);
        if (len < Epsilon) return Array.Empty<double>();
        double s = size / len;
        double c = s*Math.Cos(turn), d = s*Math.Sin(turn);
        return new double[] { c, d, -c*ox-d*oy, d,-c,-d*ox+c*oy, 0,0,1 };
    }

    [JSExport]
    public static double[] Plane(double[] p, double width, double height)
    {
        if(p.Length!=8 || !(width>0 && height>0)) return Array.Empty<double>();
        // Four convex corners in order, starting at the top left. Solve the
        // eight projective constraints with scaled partial pivoting.
        var m = new double[8,9];
        double last = 0;
        for (int i=0; i<4; i++)
        {
            int r=2*i, j=(r+2)%8, k=(r+4)%8;
            double x=p[r], y=p[r+1];
            double cross=(p[j]-x)*(p[k+1]-y)-(p[j+1]-y)*(p[k]-x);
            if (Math.Abs(cross)<Epsilon || last*cross<0) return Array.Empty<double>();
            last=cross;
            double u=(i==1 || i==2)?width:0, v=i<2?height:0;
            m[r,0]=x; m[r,1]=y; m[r,2]=1;
            m[r+1,3]=x; m[r+1,4]=y; m[r+1,5]=1;
            m[r,6]=-x*u; m[r,7]=-y*u; m[r,8]=u;
            m[r+1,6]=-x*v; m[r+1,7]=-y*v; m[r+1,8]=v;
        }
        for(int i=0;i<8;i++)
        {
            int pivot=i;
            for(int r=i+1;r<8;r++) if(Math.Abs(m[r,i])>Math.Abs(m[pivot,i])) pivot=r;
            if(Math.Abs(m[pivot,i])<Epsilon) return Array.Empty<double>();
            double divisor=m[pivot,i];
            for(int c=i;c<9;c++)
            {
                (m[i,c],m[pivot,c])=(m[pivot,c],m[i,c]);
                m[i,c]/=divisor;
            }
            for(int r=0;r<8;r++) if(r!=i)
            {
                double f=m[r,i];
                for(int c=i;c<9;c++) m[r,c]-=f*m[i,c];
            }
        }
        var result=new double[9];
        for(int i=0;i<8;i++) result[i]=m[i,8];
        result[8]=1;
        return result;
    }

    [JSExport]
    public static double[] Inverse(double[] m)
    {
        if(m.Length!=9) return Array.Empty<double>();
        var inv=new double[9];
        for(int row=0;row<3;row++)
        for(int col=0;col<3;col++)
        {
            int r1=(col+1)%3*3, r2=(col+2)%3*3, c1=(row+1)%3, c2=(row+2)%3;
            inv[row*3+col]=m[r1+c1]*m[r2+c2]-m[r1+c2]*m[r2+c1];
        }
        // Homogeneous matrices are defined up to a non-zero scalar.
        return inv;
    }

    [JSExport]
    public static double[] Project(double[] p, double[] m)
    {
        if(m.Length!=9 || p.Length%2!=0) return Array.Empty<double>();
        var result=new double[p.Length];
        for(int i=0;i<p.Length;i+=2)
        {
            double x=p[i], y=p[i+1], z=m[6]*x+m[7]*y+m[8];
            result[i]   = Math.Abs(z)<1e-15 ? double.NaN : (m[0]*x+m[1]*y+m[2])/z;
            result[i+1] = Math.Abs(z)<1e-15 ? double.NaN : (m[3]*x+m[4]*y+m[5])/z;
        }
        return result;
    }

    [JSExport]
    public static double Angle(double[] p, int mode)
    {
        // O, A, B in the coordinate space requested by the caller.
        if(p.Length<6) return double.NaN;
        var o=Point(p,0); var a=Point(p,2); var b=Point(p,4);
        if(a==o || b==o) return double.NaN;
        double signed=MathHelper.Degrees(GeometryHelper.GetAngle(o,a,b));
        return mode switch {1=>signed, 2=>180-Math.Abs(signed), 3=>360-Math.Abs(signed),
            4=>-signed, 5=>signed<0?signed+360:signed, _=>Math.Abs(signed)};
    }

    [JSExport]
    public static double[] Path(double[] p)
    {
        // Length, enclosed area, horizontal/vertical displacement, perimeter,
        // initial orientation, diameter, circle area, circumference.
        if(p.Length<4 || p.Length%2!=0) return Array.Empty<double>();
        double len=0, area=0;
        for(int i=0;i<p.Length;i+=2)
        {
            int j=(i+2)%p.Length;
            area+=p[i]*p[j+1]-p[i+1]*p[j];
            if(j>0) len+=GeometryHelper.GetDistance(Point(p,i),Point(p,j));
        }
        double close=GeometryHelper.GetDistance(Point(p,0),Point(p,p.Length-2));
        double angle=MathHelper.Degrees(Math.Atan2(p[3]-p[1],p[2]-p[0]));
        return new double[]{len, Math.Abs(area)*0.5, p[^2]-p[0], p[^1]-p[1],
            len+close, angle, len*2, Math.PI*len*len, Math.PI*len*2};
    }

    [JSExport]
    public static double Near(double x, double y, double[] p, bool closed)
    {
        if(p.Length<2 || p.Length%2!=0) return double.PositiveInfinity;
        double min=Distance(x,y,p[0],p[1]);
        for(int i=0;i<(closed?p.Length:p.Length-2);i+=2)
        {
            int j=(i+2)%p.Length;
            double dx=p[j]-p[i], dy=p[j+1]-p[i+1], l=dx*dx+dy*dy;
            double t=l>Epsilon ? Math.Clamp(((x-p[i])*dx+(y-p[i+1])*dy)/l,0,1) : 0;
            min=Math.Min(min,Distance(x,y,p[i]+dx*t,p[i+1]+dy*t));
        }
        return min;
    }

    [JSExport]
    public static double[] Snap(double x,double y,double a,double b,double degrees)
    {
        double delta=degrees*Math.PI/180.0;
        if(delta<=0) return new double[]{a,b};
        double theta=Math.Round(Math.Atan2(b-y,a-x)/delta)*delta;
        double r=Distance(x,y,a,b);
        return new double[]{x+r*Math.Cos(theta),y+r*Math.Sin(theta)};
    }

    [JSExport]
    public static double[] Interpolate(double[] a,double[] b,double t0,double t1,double t)
    {
        if(t1<=t0 || a.Length!=b.Length) return a;
        double w=Math.Clamp((t-t0)/(t1-t0),0,1);
        var v=new double[a.Length];
        for(int i=0;i<a.Length;i++) v[i]=a[i]+(b[i]-a[i])*w;
        return v;
    }

    [JSExport]
    public static double[] Grid(double[] corners,int cols,int rows)
    {
        var matrix=Plane(corners,1,1);
        if(matrix.Length!=9 || cols<1 || rows<1 || cols>100 || rows>100) return Array.Empty<double>();
        var points=new double[(cols+rows+2)*4];
        int n=0;
        for(int i=0;i<=cols;i++) {
            points[n++]=(double)i/cols; points[n++]=0;
            points[n++]=(double)i/cols; points[n++]=1;
        }
        for(int i=0;i<=rows;i++) {
            points[n++]=0; points[n++]=(double)i/rows;
            points[n++]=1; points[n++]=(double)i/rows;
        }
        return Project(points,Inverse(matrix));
    }
}
