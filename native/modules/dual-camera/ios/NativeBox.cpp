#include "SinkerBox.h"
#include "BoxTrack.hpp"
#include <new>
using namespace sinker;
// C ABI for portrait Y or a 90-degree clockwise preview of a landscape Y plane.
// Return only verified trajectory hints. Geometry fit is not a publishable speed.
extern "C" BoxTrack* sinker_box_new(){return new(std::nothrow) BoxTrack();}
extern "C" void sinker_box_delete(BoxTrack* b){delete b;}
extern "C" void sinker_box_reset(BoxTrack* b){if(b)b->reset();}
extern "C" int sinker_box_feed(BoxTrack* b,const uint8_t *y,size_t bytes,
    int width,int height,int stride,double timestamp,double focal,double *out,int capacity){
    if(!b||!y||!out||capacity<1||width<1080||height<1080||stride<width||
       width>4096||height>4096||stride>16384||bytes<size_t(height)*stride||
       !std::isfinite(timestamp)||timestamp<0||!(focal>=1350&&focal<=3900))return 0;
    const auto center=y+((height-1080)/2)*stride+(width-1080)/2;
    bool rotate=width>height;
    auto result=b->feed(rotate?center+1079*stride:center,rotate?1:stride,
         rotate?-stride:1,timestamp,focal,[](const auto&){});
    if(!result.count||b->evidence.size()>size_t(capacity))return 0;
    int k=0;
    for(const auto &p:b->evidence){
        out[k++]=p.t;out[k++]=p.x;out[k++]=p.y+420;out[k++]=p.d;out[k++]=p.q;
    }
    return k/5;
}
