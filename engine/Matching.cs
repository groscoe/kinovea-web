// SPDX-License-Identifier: GPL-2.0-only
using System;
using System.Runtime.InteropServices.JavaScript;

public static partial class Engine
{
    // Both buffers are small, square RGBA crops from the source frame, with
    // odd side lengths. Return displacement in source pixels and correlation.
    [JSExport]
    public static double[] Match(byte[] patch, byte[] region, int radius, int search)
    {
        if(radius<2 || radius>64 || search<1 || search>128) return Array.Empty<double>();
        int side=2*radius+1, stride=side+2*search;
        if(patch.Length!=4*side*side || region.Length!=4*stride*stride) return Array.Empty<double>();
        static int[] Intensity(byte[] source) {
            int[] result=new int[source.Length/4];
            for(int i=0;i<result.Length;i++)
                result[i]=(77*source[i*4]+150*source[i*4+1]+29*source[i*4+2])>>8;
            return result;
        }
        var a=Intensity(patch); var b=Intensity(region);
        int bestX=search,bestY=search;
        double best=-2, confidence=-1;
        // Coarse pass, then a dense pass at and around the best location.
        for(int pass=0;pass<2;pass++) {
            int step=pass==0?2:1;
            int extent=pass==0?search:3;
            int l=Math.Max(0,bestX-extent), r=Math.Min(search*2,bestX+extent);
            int top=Math.Max(0,bestY-extent), bottom=Math.Min(search*2,bestY+extent);
            double ma=0,aa=0,n=0;
            for(int y=0;y<side;y+=step)
            for(int x=0;x<side;x+=step) {
                int v=a[y*side+x]; ma+=v;aa+=v*v;n++;
            }
            double va=aa-ma*ma/n;
            if(va<=2*n) return new double[]{0,0,-1};
            best=-2;
            for(int j=top;j<=bottom;j+=step)
            for(int i=l;i<=r;i+=step) {
                double mb=0,bb=0,ab=0;
                for(int y=0;y<side;y+=step) {
                    int row=(j+y)*stride+i, pa=y*side;
                    for(int x=0;x<side;x+=step) {
                        int v=b[row+x];mb+=v;bb+=v*v;ab+=a[pa+x]*v;
                    }
                }
                double vb=bb-mb*mb/n;
                if(vb<1e-8) continue;
                double corr=(ab-ma*mb/n)/Math.Sqrt(va*vb);
                double d=(i-search)*(i-search)+(j-search)*(j-search);
                double score=corr-0.015*d/(search*search);
                if(score>best){best=score;confidence=corr;bestX=i;bestY=j;}
            }
        }
        return new double[]{bestX-search,bestY-search,confidence};
    }
}
