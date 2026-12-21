#pragma once
#include <vector>
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <array>
#include <utility>
namespace sinker {
using std::vector;
struct Spot {double t,x,y,d,q;bool rectangle=false;};
struct Flight { double start=0,end=0,kmh=0,scatter=0;int count=0; };
static double median(vector<double> v) {
    if (v.empty()) return NAN;
    auto m=v.begin()+v.size()/2;
    std::nth_element(v.begin(),m,v.end());
    return *m;
}
// Accept the central 1080-square Y plane at original scale, portrait orientation.
class BoxTrack {
    static constexpr int N=270, S=1080, rays=36, history=12;
    using Byte=uint8_t;
    using Grid=std::array<Byte,N*N>;
    std::array<Grid,history> past{};
    std::array<double,rays> u{},v{};
    Grid mask{};
    Grid current{};
    std::array<int,N*N> queue{};
    uint64_t tick=0;
    double lastT=-1,locked=-1;
    struct Track { vector<Spot> path; double merit; };
    vector<Track> tracks;
    static float read(const Byte *a,int row,int col,double x,double y){
        int i=int(x),j=int(y);float fx=x-i,fy=y-j;
        auto p=a+i*col+j*row;
        return (1-fy)*((1-fx)*p[0]+fx*p[col])+fy*((1-fx)*p[row]+fx*p[row+col]);
    }
    // Fit both polarities. A shaded ball can be darker than the back wall.
    Spot refine(const Byte *a,int row,int col,double t,double x,double y,double r) {
        double q=0;
        for(int it=0;it<4;it++){
            if(r<6||r>61||std::min({x,y,S-x,S-y})<r*1.6+5)return {};
            double offset=0,du=0,dv=0,s=0;
            const double range=std::max(2.0,r*(it==0?.43:it==1?.25:.14));
            double l=0;
            for(int k=0;k<rays;k++){
                auto at=[&](double h){return read(a,row,col,x+h*u[k],y+h*v[k]);};
                double best=0,loc=0;
                for(double h=r-range;h<=r+range;h+=1){
                    double score=std::abs(at(h+2)-at(h-2))/(1+std::pow((h-r)/range,2));
                    if(score>best){best=score;loc=h;}
                }
                if(best<10)continue;
                double moment=0,weight=0;
                auto polarity=at(loc+2)>at(loc-2)?1:-1;
                for(int j=-3;j<=3;j++){
                    double c=std::max(0.,double(polarity*(at(loc+j+.5)-at(loc+j-.5))));
                    moment+=j*c;weight+=c;
                }
                double d=loc+moment/std::max(1.,weight)-r;
                double w=std::min(1.,best/24);
                offset+=w*d;du+=d*w*u[k];dv+=d*w*v[k];s+=w;
                if(std::abs(d)<std::max(1.9,.12*r))l+=w;
            }
            if(s<9)return {};
            q=l/rays;
            x+=1.8*du/s;y+=1.8*dv/s;r+=offset/s;
        }
        return {t,x,y,r*2,q};
    }
    // Same conservative four-corner veto as Sinker ball-shape.ts. Check raw pixels.
    static bool rectangular(const Byte *a,int row,int col,const Spot &p) {
        const int x=std::lround(p.x),y=std::lround(p.y),r=int(std::ceil(p.d));
        if(r<16||std::min({x,y,S-1-x,S-1-y})<r)return false;
        auto at=[&](int u,int v){return int(a[u*col+v*row]);};
        int c=at(x,y),bg=std::max({at(x-r,y),at(x+r,y),at(x,y-r),at(x,y+r)});
        if(c-bg<45)return false;
        auto bright=[&](int u,int v){return 2*at(u,v)>c+bg;};
        auto edge=[&](int dx,int dy){
            int i=1;
            while(i<r&&bright(x+i*dx,y+i*dy))i++;
            return i;
        };
        int l=x-edge(-1,0),right=x+edge(1,0),top=y-edge(0,-1),bottom=y+edge(0,1);
        int w=right-l-1,h=bottom-top-1;
        if(std::min(w,h)<16||std::max(w,h)>r*1.5)return false;
        for(int u:{-1,1})for(int v:{-1,1}){
            int a=u<0?l:right,b=v<0?top:bottom;
            if(!bright(a-2*u,b-2*v)||bright(a,b-2*v)||bright(a-2*u,b))return false;
        }
        return true;
    }
    static Flight fit(const vector<Spot>&p,double f);
    Flight advance(const vector<Spot>&spots,double t,double f);
public:
    vector<Spot> evidence;
    BoxTrack(){for(int i=0;i<rays;i++){u[i]=cos(i*2*M_PI/rays);v[i]=sin(i*2*M_PI/rays);}}
    void reset(){tick=0;tracks.clear();evidence.clear();lastT=locked=-1;}
    template<class Inspect>
    Flight feed(const Byte *a,int row,int col,double t,double f,Inspect inspect){
        if(!a||!std::isfinite(t)||!std::isfinite(f)||f<=0)return {};
        if(lastT>=0&&(t<=lastT||t-lastT>.10))reset();
        lastT=t;
        auto &bg=past[tick%history];
        int active=0;
        for(int j=0;j<N;j++){
            auto base=a+(j*4+1)*row+col;
            for(int i=0;i<N;i++){
                auto src=base+4*i*col;
                int at=j*N+i;
                int c=0; for(int a=-1;a<=2;a++)for(int b=-1;b<=2;b++)c+=src[a*row+b*col];c=(c+8)/16;
                current[at]=c;
            }
        }
        // Estimate the illumination shift on each background tile before subtraction.
        constexpr int block=18;
        for(int y=0;y<N;y+=block)for(int x=0;x<N;x+=block){
            int delta[25],k=0;
            for(int j=y;j<y+block;j+=4)for(int i=x;i<x+block;i+=4){
                int at=j*N+i; delta[k++]=int(current[at])-bg[at];
            }
            std::nth_element(delta,delta+12,delta+25);
            const int change=std::clamp(delta[12],-42,42);
            for(int j=y;j<y+block;j++)for(int i=x;i<x+block;i++){
                int at=j*N+i;
                mask[at]=std::abs(int(current[at])-bg[at]-change)>16;
                active+=mask[at];
            }
        }
        bg=current;
        tick++;
        if(tick<=history||t<locked||active>N*N*.25)return {};
        vector<Spot> spots;
        for(int iy=2;iy<N-2;iy++) for(int ix=2;ix<N-2;ix++){
            int root=iy*N+ix;
            if(!mask[root])continue;
            int x0=ix,y0=iy,x1=ix,y1=iy;
            int end=1;queue[0]=root;mask[root]=0;
            for(int cur=0;cur<end;cur++){
                int n=queue[cur],x=n%N,y=n/N;
                x0=std::min(x,x0);x1=std::max(x,x1);y0=std::min(y,y0);y1=std::max(y,y1);
                if(x<2||y<2||x>=N-2||y>=N-2)continue;
                for(int l=n-2*N;l<=n+2*N;l+=N) for(int z=l-2;z<=l+2;z++)
                    if(mask[z]){mask[z]=0;queue[end++]=z;}
            }
            int w=x1-x0+1,h=y1-y0+1;
            if(end<10||std::min(w,h)<3||std::max(w,h)>28||std::abs(w-h)>.5*std::max(w,h)||end<.32*w*h)continue;
            double x=(x0+x1)*2+1.5,y=(y0+y1)*2+1.5;
            int val=0;
            for(int k=0;k<end;k++)val+=bg[queue[k]];
            if(val<end*115)continue;
            auto p=refine(a,row,col,t,x,y,(w+h)*1.);
            if(p.q>=.48&&p.d>12&&p.d<108){p.rectangle=rectangular(a,row,col,p);spots.push_back(p);}
            if(spots.size()>=12)break;
        }
        inspect(spots);
        return advance(spots,t,f);
    }
};
}
namespace sinker {
inline Flight BoxTrack::fit(const vector<Spot>&p,double f){
    const int n=int(p.size());
    if(n<10||p.back().t-p.front().t<.225||p.back().d>p.front().d*.63)return {};
    int corners=0;
    for(const auto&pt:p)if(pt.rectangle&&++corners>=3)return {};
    constexpr double ball=.07315,K=.006;
    const double factor=f*ball;
    vector<double> z,slopes;
    for(int i=0;i<n;i++){
        const auto &a=p[i];
        const double off=std::hypot(a.x-540,a.y-540)/f;
        z.push_back(std::expm1(K*factor*(1+off*off*.25)/a.d)/K);
        for(int j=0;j<i;j++){
            double dt=a.t-p[j].t;
            if(dt>.095)slopes.push_back((z[i]-z[j])/dt);
        }
    }
    if(slopes.empty())return {};
    double v=median(slopes), intercept=0;
    vector<double> b;
    for(int i=0;i<n;i++)b.push_back(z[i]-v*(p[i].t-p[0].t));
    intercept=median(b);
    for(int j=0;j<5;j++){
        double sw=0,sx=0,sy=0,sxx=0,sxy=0;
        for(int i=0;i<n;i++){
            const double t=p[i].t-p[0].t,d=p[i].d;
            double error=(z[i]-intercept-v*t)*d*d/factor;
            double w=std::pow(std::min(d,46.),2)*p[i].q*p[i].q/(1+error*error);
            sw+=w;sx+=t*w;sy+=z[i]*w;sxx+=t*t*w;sxy+=t*z[i]*w;
        }
        if(sw*sxx-sx*sx<1e-7)return {};
        v=(sw*sxy-sx*sy)/(sw*sxx-sx*sx);
        intercept=(sy-v*sx)/sw;
    }
    vector<double> errors;
    int first=-1,last=0;
    for(int i=0;i<n;i++){
        double e=std::abs((z[i]-intercept-v*(p[i].t-p[0].t))*p[i].d*p[i].d/factor);
        if(e<1.8){if(first<0)first=i;last=i;errors.push_back(e);}
    }
    const double speed=v*3.6*std::exp(-K);
    if(errors.size()<9||int(errors.size())*3<2*n||!(speed>=45&&speed<=180)||intercept<1||intercept>8)return {};
    double span=p[last].t-p[first].t;
    if(span<.18||std::hypot(p[last].x-p[first].x,p[last].y-p[first].y)<30)return {};
    return {p[first].t,p[last].t,speed,median(errors),int(errors.size())};
}
inline Flight BoxTrack::advance(const vector<Spot>&spots,double t,double f){
    vector<Track> next;
    for(auto &p:spots){
        Track best{{p},p.q};
        for(const auto &tr:tracks){
            const auto &a=tr.path.back();
            double dt=t-a.t;
            if(dt<=0||dt>.085||p.d>a.d*1.13||p.d<a.d/(1+.32*dt*a.d)*.78)continue;
            double dx=0,dy=0,limit=a.d*dt*62;
            if(tr.path.size()>=2){
                auto &b=tr.path[tr.path.size()-std::min<size_t>(tr.path.size(),4)];
                double k=dt/(a.t-b.t)*p.d/b.d;
                dx=(a.x-b.x)*k;dy=(a.y-b.y)*k;
                limit=std::max(9.,a.d*.47)*(1+dt*6);
            }
            double err=std::hypot(p.x-a.x-dx,p.y-a.y-dy);
            double merit=tr.merit+p.q-.3*err/limit;
            if(err<=limit&&merit>best.merit){
                best=tr;best.path.push_back(p);best.merit=merit;
            }
        }
        next.push_back(std::move(best));
    }
    for(auto &tr:tracks)if(t-tr.path.back().t<.08&&t-tr.path[0].t<.58)next.push_back(std::move(tr));
    tracks.swap(next);
    Flight top;
    for(auto &tr:tracks){
        auto &p=tr.path;
        if(p.back().t!=t||p.size()<10||p.front().d<36)continue;
        auto candidate=fit(p,f);
        if(candidate.count>top.count){top=candidate;evidence=p;}
    }
    if(top.count){locked=t+1.1;tracks.clear();}
    return top;
}
}
