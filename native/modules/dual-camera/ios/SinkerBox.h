#pragma once
#include <stdint.h>
#include <stddef.h>
#ifdef __cplusplus
namespace sinker { class BoxTrack; }
typedef sinker::BoxTrack SinkerBox;
extern "C" {
#else
typedef struct SinkerBox SinkerBox;
#endif
SinkerBox *sinker_box_new(void);
void sinker_box_reset(SinkerBox *);
void sinker_box_delete(SinkerBox *);
// capacity in points, each with five doubles: PTS, x, y, diameter, score.
int sinker_box_feed(SinkerBox *,const uint8_t *,size_t,int,int,int,double,double,double *,int);
#ifdef __cplusplus
}
#endif
