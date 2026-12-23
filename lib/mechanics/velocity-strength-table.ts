/**
 * 비시즌 구속 훈련(VELO-16W-01, 2026-12-23) — 별도 웨이트 · 스프린트 예시표(원문 29~36쪽) 396줄.
 * 승인된 설계 자료 `싱커-16주-투구설계-1223/시즌별-신체훈련.csv` 에서 후보 · 영상 ID · 상태 칸을 뺀 그대로다(시범 영상은
 * lib/mechanics/velocity-media.ts 가 검수된 ID 로만 잇는다 — 이 표의 후보를 쓰지 않는다).
 * 칸: 시기,주차,훈련일,순서,동작,원문명,강도·부하,세트×분량,세트 후 휴식(초),검토,쪽
 * 읽기 · 검사는 lib/mechanics/velocity-strength.ts. 이 파일은 손으로 고치지 않는다(설계 표가 바뀌면 다시 만든다).
 */
export const VELOCITY_STRENGTH_CSV = `
비시즌,1,1,1,직선 기초 홉,Rudiment Hops (Linear),Moderate,2x5yds ea,60,,30
비시즌,1,1,2,한발 바운드,Single Leg Bounds,Moderate,1x10yds ea,60,,30
비시즌,1,1,3,측면 5-10-5,Lateral 5-10-5,Near Maximal,2x1ea,90,,30
비시즌,1,1,4,하프닐링 출발 질주,Half Kneeling Sprint Starts,Near Maximal,2x10yds ea,60,,30
비시즌,1,1,A1,고블렛 스쿼트,Goblet Squat,2-3 RIR,3x6,120,,30
비시즌,1,1,A2,인버티드 로우,Inverted Row,Bodyweight,3x10,60,,30
비시즌,1,1,B1,중량 푸시업,Weighted Pushup,2-3 RIR,3x8,120,,30
비시즌,1,1,B2,랜드마인 RDL,Landmine RDL,2-3 RIR,3x10,60,,30
비시즌,1,1,C1,덤벨 리버스 런지,DB Reverse Lunges,3 RIR,3x12ea,120,,30
비시즌,1,1,C2,스위머,Swimmers,N/A,3x8,60,,30
비시즌,1,1,D1,밴드 리버스 플라이,Band Reverse Fly,Light,3x15,60,,30
비시즌,1,1,D2,파머스 캐리,Farmer’s Carry,Near Maximal,3x20yds,60,,30
비시즌,2,1,1,직선 기초 홉,Rudiment Hops (Linear),Moderate,2x5yds ea,60,,30
비시즌,2,1,2,한발 바운드,Single Leg Bounds,Moderate,1x10yds ea,60,,30
비시즌,2,1,3,측면 5-10-5,Lateral 5-10-5,Near Maximal,2x1ea,90,,30
비시즌,2,1,4,하프닐링 출발 질주,Half Kneeling Sprint Starts,Near Maximal,2x10yds ea,60,,30
비시즌,2,1,A1,고블렛 스쿼트,Goblet Squat,2-3 RIR,3x6,120,,30
비시즌,2,1,A2,인버티드 로우,Inverted Row,Bodyweight,3x10,60,,30
비시즌,2,1,B1,중량 푸시업,Weighted Pushup,2-3 RIR,3x8,120,,30
비시즌,2,1,B2,랜드마인 RDL,Landmine RDL,2-3 RIR,3x10,60,,30
비시즌,2,1,C1,덤벨 리버스 런지,DB Reverse Lunges,3 RIR,3x12ea,120,,30
비시즌,2,1,C2,스위머,Swimmers,N/A,3x8,60,,30
비시즌,2,1,D1,밴드 리버스 플라이,Band Reverse Fly,Light,3x15,60,,30
비시즌,2,1,D2,파머스 캐리,Farmer’s Carry,Near Maximal,3x20yds,60,,30
비시즌,3,1,1,직선 기초 홉,Rudiment Hops (Linear),Moderate,2x5yds ea,60,,30
비시즌,3,1,2,한발 바운드,Single Leg Bounds,Moderate,1x10yds ea,60,,30
비시즌,3,1,3,측면 5-10-5,Lateral 5-10-5,Near Maximal,2x1ea,90,,30
비시즌,3,1,4,하프닐링 출발 질주,Half Kneeling Sprint Starts,Near Maximal,2x10yds ea,60,,30
비시즌,3,1,A1,고블렛 스쿼트,Goblet Squat,2-3 RIR,3x6,120,,30
비시즌,3,1,A2,인버티드 로우,Inverted Row,Bodyweight,3x10,60,,30
비시즌,3,1,B1,중량 푸시업,Weighted Pushup,2-3 RIR,3x8,120,,30
비시즌,3,1,B2,랜드마인 RDL,Landmine RDL,2-3 RIR,3x10,60,,30
비시즌,3,1,C1,덤벨 리버스 런지,DB Reverse Lunges,3 RIR,3x12ea,120,,30
비시즌,3,1,C2,스위머,Swimmers,N/A,3x8,60,,30
비시즌,3,1,D1,밴드 리버스 플라이,Band Reverse Fly,Light,3x15,60,,30
비시즌,3,1,D2,파머스 캐리,Farmer’s Carry,Near Maximal,3x20yds,60,,30
비시즌,4,1,1,직선 기초 홉,Rudiment Hops (Linear),Moderate,2x5yds ea,60,,30
비시즌,4,1,2,한발 바운드,Single Leg Bounds,Moderate,1x10yds ea,60,,30
비시즌,4,1,3,측면 5-10-5,Lateral 5-10-5,Near Maximal,2x2ea,90,,30
비시즌,4,1,4,하프닐링 출발 질주,Half Kneeling Sprint Starts,Near Maximal,3x10yds ea,60,,30
비시즌,4,1,A1,고블렛 스쿼트,Goblet Squat,2-3 RIR,4x6,120,,30
비시즌,4,1,A2,인버티드 로우,Inverted Row,Bodyweight,4x10,60,,30
비시즌,4,1,B1,중량 푸시업,Weighted Pushup,2-3 RIR,4x8,120,,30
비시즌,4,1,B2,랜드마인 RDL,Landmine RDL,2-3 RIR,4x8,60,,30
비시즌,4,1,C1,덤벨 리버스 런지,DB Reverse Lunges,3 RIR,3x10ea,120,,30
비시즌,4,1,C2,스위머,Swimmers,N/A,3x8,60,,30
비시즌,4,1,D1,밴드 리버스 플라이,Band Reverse Fly,Light,3x20,60,,30
비시즌,4,1,D2,파머스 캐리,Farmer’s Carry,Near Maximal,3x15yds,60,,30
비시즌,5,1,1,직선 기초 홉,Rudiment Hops (Linear),Moderate,2x5yds ea,60,,30
비시즌,5,1,2,한발 바운드,Single Leg Bounds,Moderate,1x10yds ea,60,,30
비시즌,5,1,3,측면 5-10-5,Lateral 5-10-5,Near Maximal,2x2ea,90,,30
비시즌,5,1,4,하프닐링 출발 질주,Half Kneeling Sprint Starts,Near Maximal,3x10yds ea,60,,30
비시즌,5,1,A1,고블렛 스쿼트,Goblet Squat,2-3 RIR,4x6,120,,30
비시즌,5,1,A2,인버티드 로우,Inverted Row,Bodyweight,4x10,60,,30
비시즌,5,1,B1,중량 푸시업,Weighted Pushup,2-3 RIR,4x8,120,,30
비시즌,5,1,B2,랜드마인 RDL,Landmine RDL,2-3 RIR,4x8,60,,30
비시즌,5,1,C1,덤벨 리버스 런지,DB Reverse Lunges,3 RIR,3x10ea,120,,30
비시즌,5,1,C2,스위머,Swimmers,N/A,3x8,60,,30
비시즌,5,1,D1,밴드 리버스 플라이,Band Reverse Fly,Light,3x20,60,,30
비시즌,5,1,D2,파머스 캐리,Farmer’s Carry,Near Maximal,3x15yds,60,,30
비시즌,6,1,1,직선 기초 홉,Rudiment Hops (Linear),Moderate,2x5yds ea,60,,30
비시즌,6,1,2,한발 바운드,Single Leg Bounds,Moderate,1x10yds ea,60,,30
비시즌,6,1,3,측면 5-10-5,Lateral 5-10-5,Near Maximal,1x1ea,90,,30
비시즌,6,1,4,하프닐링 출발 질주,Half Kneeling Sprint Starts,Near Maximal,1x10yds ea,60,,30
비시즌,6,1,A1,고블렛 스쿼트,Goblet Squat,2-3 RIR,3x6,120,,30
비시즌,6,1,A2,인버티드 로우,Inverted Row,Bodyweight,3x8,60,,30
비시즌,6,1,B1,중량 푸시업,Weighted Pushup,2-3 RIR,3x8,120,,30
비시즌,6,1,B2,랜드마인 RDL,Landmine RDL,2-3 RIR,3x8,60,,30
비시즌,6,1,C1,덤벨 리버스 런지,DB Reverse Lunges,3 RIR,2x10ea,120,,30
비시즌,6,1,C2,스위머,Swimmers,N/A,3x8,60,,30
비시즌,6,1,D1,밴드 리버스 플라이,Band Reverse Fly,Light,2x20,60,,30
비시즌,6,1,D2,파머스 캐리,Farmer’s Carry,Near Maximal,2x15yds,60,,30
비시즌,1,2,1,푸시업 자세 출발 질주,Pushup Sprint Starts,Near Maximal,2x15yds ea,90,,31
비시즌,1,2,2,메디신볼 스텝 비하인드 스쿱 토스,Medball Step Behind Scoop,6-8lbs,2x3ea,60,,31
비시즌,1,2,3,더블 하이덴 후 질주,Double Heiden to Sprint,Near Maximal,2x10yds ea,90,,31
비시즌,1,2,4,하프닐링 메디신볼 슬램 후 더블 하이덴,HK Medball Slam to Double Heider,6-8lbs,2x2ea,60,,31
비시즌,1,2,A1,랜드마인 레터럴 런지,Landmine Lateral Lunge,2-3 RIR,3x5ea,120,,31
비시즌,1,2,A2,뉴트럴 그립 풀업,Neutral Grip Pullups,Bodyweight,3x4-6,60,,31
비시즌,1,2,B1,하프닐링 덤벨 오버헤드 프레스,Half Kneeling DB Overhead Press,3 RIR,3x10ea,120,,31
비시즌,1,2,B2,케이블 팔로프 프레스,Cable Pallof Press,2RIR,3x8ea,60,,31
비시즌,1,2,C1,높은 박스 스텝업,High Box Step Ups,3 RIR,3x8ea,120,,31
비시즌,1,2,C2,T 푸시업,T-Pushups,Bodyweight,3x4-6ea,60,,31
비시즌,1,2,D1,케이블 외회전,Cable External Rotations,3-4 RIR,3x12ea,60,,31
비시즌,1,2,D2,어깨 내회전 등척성 버티기,Shoulder Internal Rotation ISO,Near Maximal,3x10seconds ea,60,,31
비시즌,2,2,1,푸시업 자세 출발 질주,Pushup Sprint Starts,Near Maximal,2x15yds ea,90,,31
비시즌,2,2,2,메디신볼 스텝 비하인드 스쿱 토스,Medball Step Behind Scoop,6-8lbs,2x3ea,60,,31
비시즌,2,2,3,더블 하이덴 후 질주,Double Heiden to Sprint,Near Maximal,2x10yds ea,90,,31
비시즌,2,2,4,하프닐링 메디신볼 슬램 후 더블 하이덴,HK Medball Slam to Double Heider,6-8lbs,2x2ea,60,,31
비시즌,2,2,A1,랜드마인 레터럴 런지,Landmine Lateral Lunge,2-3 RIR,3x5ea,120,,31
비시즌,2,2,A2,뉴트럴 그립 풀업,Neutral Grip Pullups,Bodyweight,3x4-6,60,,31
비시즌,2,2,B1,하프닐링 덤벨 오버헤드 프레스,Half Kneeling DB Overhead Press,3 RIR,3x10ea,120,,31
비시즌,2,2,B2,케이블 팔로프 프레스,Cable Pallof Press,2RIR,3x8ea,60,,31
비시즌,2,2,C1,높은 박스 스텝업,High Box Step Ups,3 RIR,3x8ea,120,,31
비시즌,2,2,C2,T 푸시업,T-Pushups,Bodyweight,3x4-6ea,60,,31
비시즌,2,2,D1,케이블 외회전,Cable External Rotations,3-4 RIR,3x12ea,60,,31
비시즌,2,2,D2,어깨 내회전 등척성 버티기,Shoulder Internal Rotation ISO,Near Maximal,3x10seconds ea,60,,31
비시즌,3,2,1,푸시업 자세 출발 질주,Pushup Sprint Starts,Near Maximal,2x15yds ea,90,,31
비시즌,3,2,2,메디신볼 스텝 비하인드 스쿱 토스,Medball Step Behind Scoop,6-8lbs,2x3ea,60,,31
비시즌,3,2,3,더블 하이덴 후 질주,Double Heiden to Sprint,Near Maximal,2x10yds ea,90,,31
비시즌,3,2,4,하프닐링 메디신볼 슬램 후 더블 하이덴,HK Medball Slam to Double Heider,6-8lbs,2x2ea,60,,31
비시즌,3,2,A1,랜드마인 레터럴 런지,Landmine Lateral Lunge,2-3 RIR,3x5ea,120,,31
비시즌,3,2,A2,뉴트럴 그립 풀업,Neutral Grip Pullups,Bodyweight,3x4-6,60,,31
비시즌,3,2,B1,하프닐링 덤벨 오버헤드 프레스,Half Kneeling DB Overhead Press,3 RIR,3x10ea,120,,31
비시즌,3,2,B2,케이블 팔로프 프레스,Cable Pallof Press,2RIR,3x8ea,60,,31
비시즌,3,2,C1,높은 박스 스텝업,High Box Step Ups,3 RIR,3x8ea,120,,31
비시즌,3,2,C2,T 푸시업,T-Pushups,Bodyweight,3x4-6ea,60,,31
비시즌,3,2,D1,케이블 외회전,Cable External Rotations,3-4 RIR,3x12ea,60,,31
비시즌,3,2,D2,어깨 내회전 등척성 버티기,Shoulder Internal Rotation ISO,Near Maximal,3x10seconds ea,60,,31
비시즌,4,2,1,푸시업 자세 출발 질주,Pushup Sprint Starts,Near Maximal,3x15yds ea,90,,31
비시즌,4,2,2,메디신볼 스텝 비하인드 스쿱 토스,Medball Step Behind Scoop,6-8lbs,2x4yds ea,60,원문 단위 확인 전 잠금,31
비시즌,4,2,3,더블 하이덴 후 질주,Double Heiden to Sprint,Near Maximal,3x15yds ea,90,,31
비시즌,4,2,4,하프닐링 메디신볼 슬램 후 더블 하이덴,HK Medball Slam to Double Heider,6-8lbs,3x2ea,60,,31
비시즌,4,2,A1,랜드마인 레터럴 런지,Landmine Lateral Lunge,2-3 RIR,4x5ea,120,,31
비시즌,4,2,A2,뉴트럴 그립 풀업,Neutral Grip Pullups,Bodyweight,3x6-8,60,,31
비시즌,4,2,B1,하프닐링 덤벨 오버헤드 프레스,Half Kneeling DB Overhead Press,3 RIR,3x8ea,120,,31
비시즌,4,2,B2,케이블 팔로프 프레스,Cable Pallof Press,2RIR,3x6ea,60,,31
비시즌,4,2,C1,높은 박스 스텝업,High Box Step Ups,3 RIR,3x10ea,120,,31
비시즌,4,2,C2,T 푸시업,T-Pushups,Bodyweight,3x5-7ea,60,,31
비시즌,4,2,D1,케이블 외회전,Cable External Rotations,3-4 RIR,3x12ea,60,,31
비시즌,4,2,D2,어깨 내회전 등척성 버티기,Shoulder Internal Rotation ISO,Near Maximal,3x10seconds ea,60,,31
비시즌,5,2,1,푸시업 자세 출발 질주,Pushup Sprint Starts,Near Maximal,3x15yds ea,90,,31
비시즌,5,2,2,메디신볼 스텝 비하인드 스쿱 토스,Medball Step Behind Scoop,6-8lbs,2x4yds ea,60,원문 단위 확인 전 잠금,31
비시즌,5,2,3,더블 하이덴 후 질주,Double Heiden to Sprint,Near Maximal,3x15yds ea,90,,31
비시즌,5,2,4,하프닐링 메디신볼 슬램 후 더블 하이덴,HK Medball Slam to Double Heider,6-8lbs,3x2ea,60,,31
비시즌,5,2,A1,랜드마인 레터럴 런지,Landmine Lateral Lunge,2-3 RIR,4x5ea,120,,31
비시즌,5,2,A2,뉴트럴 그립 풀업,Neutral Grip Pullups,Bodyweight,3x6-8,60,,31
비시즌,5,2,B1,하프닐링 덤벨 오버헤드 프레스,Half Kneeling DB Overhead Press,3 RIR,3x8ea,120,,31
비시즌,5,2,B2,케이블 팔로프 프레스,Cable Pallof Press,2RIR,3x6ea,60,,31
비시즌,5,2,C1,높은 박스 스텝업,High Box Step Ups,3 RIR,3x10ea,120,,31
비시즌,5,2,C2,T 푸시업,T-Pushups,Bodyweight,3x5-7ea,60,,31
비시즌,5,2,D1,케이블 외회전,Cable External Rotations,3-4 RIR,3x12ea,60,,31
비시즌,5,2,D2,어깨 내회전 등척성 버티기,Shoulder Internal Rotation ISO,Near Maximal,3x10seconds ea,60,,31
비시즌,6,2,1,푸시업 자세 출발 질주,Pushup Sprint Starts,Near Maximal,2x15yds ea,90,,31
비시즌,6,2,2,메디신볼 스텝 비하인드 스쿱 토스,Medball Step Behind Scoop,6-8lbs,2x2ea,60,,31
비시즌,6,2,3,더블 하이덴 후 질주,Double Heiden to Sprint,Near Maximal,2x10yds ea,90,,31
비시즌,6,2,4,하프닐링 메디신볼 슬램 후 더블 하이덴,HK Medball Slam to Double Heider,6-8lbs,2x1ea,60,,31
비시즌,6,2,A1,랜드마인 레터럴 런지,Landmine Lateral Lunge,2-3 RIR,3x5ea,120,,31
비시즌,6,2,A2,뉴트럴 그립 풀업,Neutral Grip Pullups,Bodyweight,2x6-8,60,,31
비시즌,6,2,B1,하프닐링 덤벨 오버헤드 프레스,Half Kneeling DB Overhead Press,3 RIR,2x8ea,120,,31
비시즌,6,2,B2,케이블 팔로프 프레스,Cable Pallof Press,2RIR,2x6ea,60,,31
비시즌,6,2,C1,높은 박스 스텝업,High Box Step Ups,3 RIR,2x10ea,120,,31
비시즌,6,2,C2,T 푸시업,T-Pushups,Bodyweight,2x5-7ea,60,,31
비시즌,6,2,D1,케이블 외회전,Cable External Rotations,3-4 RIR,2x12ea,60,,31
비시즌,6,2,D2,어깨 내회전 등척성 버티기,Shoulder Internal Rotation ISO,Near Maximal,2x10seconds ea,60,,31
비시즌,1,3,1,측면 기초 홉,RHS (lateral),Moderate,2x15yds ea,60,약어·거리 확인,32
비시즌,1,3,2,셔플 5-10-5,Shuffle 5-10-5,Near Maximal,2x1ea,120,,32
비시즌,1,3,3,셔플 후 질주,Shuffle to Sprint,Near Maximal,2x20yds ea,90,,32
비시즌,1,3,4,45도 바운드,45 degree Bounds,Near Maximal,2x3ea,60,,32
비시즌,1,3,A1,트랩바 데드리프트,Trapbar Deadlift,2 RIR,3x5,120,,32
비시즌,1,3,A2,데드버그,Deadbugs,Bodyweight,3x6ea,60,,32
비시즌,1,3,B1,하프닐링 랜드마인 프레스,Half Kneeling Landmine Press,2 RIR,3x6ea,90,,32
비시즌,1,3,B2,덤벨 불가리안 스플릿 스쿼트,DB Bulgarian Split Squats,2-3 RIR,3x8ea,90,,32
비시즌,1,3,C1,덤벨 한발 글루트 브리지,DB SL Glute Bridge,2-3 RIR,3x10ea,60,,32
비시즌,1,3,C2,하프닐링 하이 케이블 로우,Half Kneeling High Cable Row,2 RIR,3x8ea,60,,32
비시즌,1,3,D1,엎드려 T 자세 버티기,Prone T Holds,Bodyweight,3x20s ea,60,,32
비시즌,1,3,D2,수트케이스 캐리,Suitcase Carry,Near Maximal,3x10yds ea,60,,32
비시즌,2,3,1,측면 기초 홉,RHS (lateral),Moderate,2x15yds ea,60,약어·거리 확인,32
비시즌,2,3,2,셔플 5-10-5,Shuffle 5-10-5,Near Maximal,2x1ea,120,,32
비시즌,2,3,3,셔플 후 질주,Shuffle to Sprint,Near Maximal,2x20yds ea,90,,32
비시즌,2,3,4,45도 바운드,45 degree Bounds,Near Maximal,2x3ea,60,,32
비시즌,2,3,A1,트랩바 데드리프트,Trapbar Deadlift,2 RIR,3x5,120,,32
비시즌,2,3,A2,데드버그,Deadbugs,Bodyweight,3x6ea,60,,32
비시즌,2,3,B1,하프닐링 랜드마인 프레스,Half Kneeling Landmine Press,2 RIR,3x6ea,90,,32
비시즌,2,3,B2,덤벨 불가리안 스플릿 스쿼트,DB Bulgarian Split Squats,2-3 RIR,3x8ea,90,,32
비시즌,2,3,C1,덤벨 한발 글루트 브리지,DB SL Glute Bridge,2-3 RIR,3x10ea,60,,32
비시즌,2,3,C2,하프닐링 하이 케이블 로우,Half Kneeling High Cable Row,2 RIR,3x8ea,60,,32
비시즌,2,3,D1,엎드려 T 자세 버티기,Prone T Holds,Bodyweight,3x20s ea,60,,32
비시즌,2,3,D2,수트케이스 캐리,Suitcase Carry,Near Maximal,3x10yds ea,60,,32
비시즌,3,3,1,측면 기초 홉,RHS (lateral),Moderate,2x15yds ea,60,약어·거리 확인,32
비시즌,3,3,2,셔플 5-10-5,Shuffle 5-10-5,Near Maximal,2x1ea,120,,32
비시즌,3,3,3,셔플 후 질주,Shuffle to Sprint,Near Maximal,2x20yds ea,90,,32
비시즌,3,3,4,45도 바운드,45 degree Bounds,Near Maximal,2x3ea,60,,32
비시즌,3,3,A1,트랩바 데드리프트,Trapbar Deadlift,2 RIR,3x5,120,,32
비시즌,3,3,A2,데드버그,Deadbugs,Bodyweight,3x6ea,60,,32
비시즌,3,3,B1,하프닐링 랜드마인 프레스,Half Kneeling Landmine Press,2 RIR,3x6ea,90,,32
비시즌,3,3,B2,덤벨 불가리안 스플릿 스쿼트,DB Bulgarian Split Squats,2-3 RIR,3x8ea,90,,32
비시즌,3,3,C1,덤벨 한발 글루트 브리지,DB SL Glute Bridge,2-3 RIR,3x10ea,60,,32
비시즌,3,3,C2,하프닐링 하이 케이블 로우,Half Kneeling High Cable Row,2 RIR,3x8ea,60,,32
비시즌,3,3,D1,엎드려 T 자세 버티기,Prone T Holds,Bodyweight,3x20s ea,60,,32
비시즌,3,3,D2,수트케이스 캐리,Suitcase Carry,Near Maximal,3x10yds ea,60,,32
비시즌,4,3,1,측면 기초 홉,RHS (lateral),Moderate,2x5yds ea,60,약어·거리 확인,32
비시즌,4,3,2,셔플 5-10-5,Shuffle 5-10-5,Near Maximal,3x1ea,120,,32
비시즌,4,3,3,셔플 후 질주,Shuffle to Sprint,Near Maximal,3x20yds ea,90,,32
비시즌,4,3,4,45도 바운드,45 degree Bounds,Near Maximal,2x4ea,60,,32
비시즌,4,3,A1,트랩바 데드리프트,Trapbar Deadlift,2 RIR,4x5,120,,32
비시즌,4,3,A2,데드버그,Deadbugs,Bodyweight,3x6ea,60,,32
비시즌,4,3,B1,하프닐링 랜드마인 프레스,Half Kneeling Landmine Press,2 RIR,3x6ea,90,,32
비시즌,4,3,B2,덤벨 불가리안 스플릿 스쿼트,DB Bulgarian Split Squats,2-3 RIR,3x8ea,90,,32
비시즌,4,3,C1,덤벨 한발 글루트 브리지,DB SL Glute Bridge,2-3 RIR,3x8ea,60,,32
비시즌,4,3,C2,하프닐링 하이 케이블 로우,Half Kneeling High Cable Row,2 RIR,3x6ea,60,,32
비시즌,4,3,D1,엎드려 T 자세 버티기,Prone T Holds,Bodyweight,3x25s ea,60,,32
비시즌,4,3,D2,수트케이스 캐리,Suitcase Carry,Near Maximal,3x10yds ea,60,,32
비시즌,5,3,1,측면 기초 홉,RHS (lateral),Moderate,2x5yds ea,60,약어·거리 확인,32
비시즌,5,3,2,셔플 5-10-5,Shuffle 5-10-5,Near Maximal,3x1ea,120,,32
비시즌,5,3,3,셔플 후 질주,Shuffle to Sprint,Near Maximal,3x20yds ea,90,,32
비시즌,5,3,4,45도 바운드,45 degree Bounds,Near Maximal,2x4ea,60,,32
비시즌,5,3,A1,트랩바 데드리프트,Trapbar Deadlift,2 RIR,4x5,120,,32
비시즌,5,3,A2,데드버그,Deadbugs,Bodyweight,3x6ea,60,,32
비시즌,5,3,B1,하프닐링 랜드마인 프레스,Half Kneeling Landmine Press,2 RIR,3x6ea,90,,32
비시즌,5,3,B2,덤벨 불가리안 스플릿 스쿼트,DB Bulgarian Split Squats,2-3 RIR,3x8ea,90,,32
비시즌,5,3,C1,덤벨 한발 글루트 브리지,DB SL Glute Bridge,2-3 RIR,3x8ea,60,,32
비시즌,5,3,C2,하프닐링 하이 케이블 로우,Half Kneeling High Cable Row,2 RIR,3x6ea,60,,32
비시즌,5,3,D1,엎드려 T 자세 버티기,Prone T Holds,Bodyweight,3x25s ea,60,,32
비시즌,5,3,D2,수트케이스 캐리,Suitcase Carry,Near Maximal,3x10yds ea,60,,32
비시즌,6,3,1,측면 기초 홉,RHS (lateral),Moderate,2x5yds ea,60,약어·거리 확인,32
비시즌,6,3,2,셔플 5-10-5,Shuffle 5-10-5,Near Maximal,2x1ea,120,,32
비시즌,6,3,3,셔플 후 질주,Shuffle to Sprint,Near Maximal,2x20yds ea,90,,32
비시즌,6,3,4,45도 바운드,45 degree Bounds,Near Maximal,2x3ea,60,,32
비시즌,6,3,A1,트랩바 데드리프트,Trapbar Deadlift,2 RIR,3x5,120,,32
비시즌,6,3,A2,데드버그,Deadbugs,Bodyweight,2x6ea,60,,32
비시즌,6,3,B1,하프닐링 랜드마인 프레스,Half Kneeling Landmine Press,2 RIR,2x6ea,90,,32
비시즌,6,3,B2,덤벨 불가리안 스플릿 스쿼트,DB Bulgarian Split Squats,2-3 RIR,2x8ea,90,,32
비시즌,6,3,C1,덤벨 한발 글루트 브리지,DB SL Glute Bridge,2-3 RIR,2x8ea,60,,32
비시즌,6,3,C2,하프닐링 하이 케이블 로우,Half Kneeling High Cable Row,2 RIR,2x6ea,60,,32
비시즌,6,3,D1,엎드려 T 자세 버티기,Prone T Holds,Bodyweight,2x25s ea,60,,32
비시즌,6,3,D2,수트케이스 캐리,Suitcase Carry,Near Maximal,2x10yds ea,60,,32
시즌 중,1,1,1,직선 기초 홉,Rudiment Hops (linear),Moderate,2x5yds ea,60,,34
시즌 중,1,1,2,측면 5-10-5,Lateral 5-10-5,Near Maximal,2x1ea,90,,34
시즌 중,1,1,3,하프닐링 출발 질주,Half Kneeling Sprint Starts,Near Maximal,2x10yds ea,60,,34
시즌 중,1,1,4,브로드 점프,Broad Jumps,Near Maximal,3x3,60,,34
시즌 중,1,1,A1,고블렛 스쿼트,Goblet Squat,2-3 RIR,3x6,120,,34
시즌 중,1,1,A2,인버티드 로우,Inverted Row,Bodyweight,3x10,60,,34
시즌 중,1,1,B1,중량 푸시업,Weighted Pushup,2-3 RIR,3x8,120,,34
시즌 중,1,1,B2,랜드마인 RDL,Landmine RDL,2-3 RIR,3x10,60,,34
시즌 중,1,1,C1,스위머,Swimmers,N/A,3x8,60,,34
시즌 중,1,1,C2,밴드 리버스 플라이,Band Reverse Fly,Light,3x15,60,,34
시즌 중,2,1,1,직선 기초 홉,Rudiment Hops (linear),Moderate,2x5yds ea,60,,34
시즌 중,2,1,2,측면 5-10-5,Lateral 5-10-5,Near Maximal,2x1ea,90,,34
시즌 중,2,1,3,하프닐링 출발 질주,Half Kneeling Sprint Starts,Near Maximal,2x10yds ea,60,,34
시즌 중,2,1,4,브로드 점프,Broad Jumps,Near Maximal,3x3,60,,34
시즌 중,2,1,A1,고블렛 스쿼트,Goblet Squat,2-3 RIR,3x6,120,,34
시즌 중,2,1,A2,인버티드 로우,Inverted Row,Bodyweight,3x10,60,,34
시즌 중,2,1,B1,중량 푸시업,Weighted Pushup,2-3 RIR,3x8,120,,34
시즌 중,2,1,B2,랜드마인 RDL,Landmine RDL,2-3 RIR,3x10,60,,34
시즌 중,2,1,C1,스위머,Swimmers,N/A,3x8,60,,34
시즌 중,2,1,C2,밴드 리버스 플라이,Band Reverse Fly,Light,3x15,60,,34
시즌 중,3,1,1,직선 기초 홉,Rudiment Hops (linear),Moderate,2x5yds ea,60,,34
시즌 중,3,1,2,측면 5-10-5,Lateral 5-10-5,Near Maximal,2x1ea,90,,34
시즌 중,3,1,3,하프닐링 출발 질주,Half Kneeling Sprint Starts,Near Maximal,2x10yds ea,60,,34
시즌 중,3,1,4,브로드 점프,Broad Jumps,Near Maximal,3x3,60,,34
시즌 중,3,1,A1,고블렛 스쿼트,Goblet Squat,2-3 RIR,3x6,120,,34
시즌 중,3,1,A2,인버티드 로우,Inverted Row,Bodyweight,3x10,60,,34
시즌 중,3,1,B1,중량 푸시업,Weighted Pushup,2-3 RIR,3x8,120,,34
시즌 중,3,1,B2,랜드마인 RDL,Landmine RDL,2-3 RIR,3x10,60,,34
시즌 중,3,1,C1,스위머,Swimmers,N/A,3x8,60,,34
시즌 중,3,1,C2,밴드 리버스 플라이,Band Reverse Fly,Light,3x15,60,,34
시즌 중,4,1,1,직선 기초 홉,Rudiment Hops (linear),Moderate,2x5yds ea,60,,34
시즌 중,4,1,2,측면 5-10-5,Lateral 5-10-5,Near Maximal,2x2ea,90,,34
시즌 중,4,1,3,하프닐링 출발 질주,Half Kneeling Sprint Starts,Near Maximal,3x10yds ea,60,,34
시즌 중,4,1,4,브로드 점프,Broad Jumps,Near Maximal,3x4,60,,34
시즌 중,4,1,A1,고블렛 스쿼트,Goblet Squat,2-3 RIR,4x6,120,,34
시즌 중,4,1,A2,인버티드 로우,Inverted Row,Bodyweight,4x10,60,,34
시즌 중,4,1,B1,중량 푸시업,Weighted Pushup,2-3 RIR,4x8,120,,34
시즌 중,4,1,B2,랜드마인 RDL,Landmine RDL,2-3 RIR,4x8,60,,34
시즌 중,4,1,C1,스위머,Swimmers,N/A,3x8,60,,34
시즌 중,4,1,C2,밴드 리버스 플라이,Band Reverse Fly,Light,3x20,60,,34
시즌 중,5,1,1,직선 기초 홉,Rudiment Hops (linear),Moderate,2x5yds ea,60,,34
시즌 중,5,1,2,측면 5-10-5,Lateral 5-10-5,Near Maximal,2x2ea,90,,34
시즌 중,5,1,3,하프닐링 출발 질주,Half Kneeling Sprint Starts,Near Maximal,3x10yds ea,60,,34
시즌 중,5,1,4,브로드 점프,Broad Jumps,Near Maximal,3x4,60,,34
시즌 중,5,1,A1,고블렛 스쿼트,Goblet Squat,2-3 RIR,4x6,120,,34
시즌 중,5,1,A2,인버티드 로우,Inverted Row,Bodyweight,4x10,60,,34
시즌 중,5,1,B1,중량 푸시업,Weighted Pushup,2-3 RIR,4x8,120,,34
시즌 중,5,1,B2,랜드마인 RDL,Landmine RDL,2-3 RIR,4x8,60,,34
시즌 중,5,1,C1,스위머,Swimmers,N/A,3x8,60,,34
시즌 중,5,1,C2,밴드 리버스 플라이,Band Reverse Fly,Light,3x20,60,,34
시즌 중,6,1,1,직선 기초 홉,Rudiment Hops (linear),Moderate,1x5yds ea,60,,34
시즌 중,6,1,2,측면 5-10-5,Lateral 5-10-5,Near Maximal,1x1ea,90,,34
시즌 중,6,1,3,하프닐링 출발 질주,Half Kneeling Sprint Starts,Near Maximal,1x10yds ea,60,,34
시즌 중,6,1,4,브로드 점프,Broad Jumps,Near Maximal,2x4,60,,34
시즌 중,6,1,A1,고블렛 스쿼트,Goblet Squat,2-3 RIR,3x6,120,,34
시즌 중,6,1,A2,인버티드 로우,Inverted Row,Bodyweight,3x8,60,,34
시즌 중,6,1,B1,중량 푸시업,Weighted Pushup,2-3 RIR,2x8,120,,34
시즌 중,6,1,B2,랜드마인 RDL,Landmine RDL,2-3 RIR,2x8,60,,34
시즌 중,6,1,C1,스위머,Swimmers,N/A,2x8,60,,34
시즌 중,6,1,C2,밴드 리버스 플라이,Band Reverse Fly,Light,2x20,60,,34
시즌 중,1,2,1,푸시업 자세 출발 질주,Pushup Sprint Starts,Near Maximal,2x15yds ea,90,,35
시즌 중,1,2,2,메디신볼 스텝 비하인드 스쿱 토스,Medball Step Behind Scoop Toss,6-8lbs,2x3ea,60,,35
시즌 중,1,2,3,더블 하이덴 후 질주,Double Heiden to Sprint,Near Maximal,2x10yds ea,90,,35
시즌 중,1,2,4,하프닐링 메디신볼 슬램 후 더블 하이덴,HK Medball Slam to Double Heiden,6-8lbs,2x2ea,60,,35
시즌 중,1,2,A1,랜드마인 레터럴 런지,Landmine Lateral Lunge,2-3 RIR,3x5ea,120,,35
시즌 중,1,2,A2,뉴트럴 그립 풀업,Neutral Grip Pullups,Bodyweight,3x4-6,60,,35
시즌 중,1,2,B1,하프닐링 덤벨 오버헤드 프레스,Half Kneeling DB Overhead Press,2-3 RIR,3x10yea,120,원문 단위 확인 전 잠금,35
시즌 중,1,2,B2,케이블 팔로프 프레스,Cable Pallof Press,2 RIR,3x8ea,60,,35
시즌 중,1,2,C1,케이블 외회전,Cable External Rotations,3-4RIR,3x12ea,60,,35
시즌 중,1,2,C2,어깨 내회전 등척성 버티기,Shoulder Internal Rotation Iso,Near Maximal,3x10seconds ea,60,,35
시즌 중,2,2,1,푸시업 자세 출발 질주,Pushup Sprint Starts,Near Maximal,2x15yds ea,90,,35
시즌 중,2,2,2,메디신볼 스텝 비하인드 스쿱 토스,Medball Step Behind Scoop Toss,6-8lbs,2x3ea,60,,35
시즌 중,2,2,3,더블 하이덴 후 질주,Double Heiden to Sprint,Near Maximal,2x10yds ea,90,,35
시즌 중,2,2,4,하프닐링 메디신볼 슬램 후 더블 하이덴,HK Medball Slam to Double Heiden,6-8lbs,2x2ea,60,,35
시즌 중,2,2,A1,랜드마인 레터럴 런지,Landmine Lateral Lunge,2-3 RIR,3x5ea,120,,35
시즌 중,2,2,A2,뉴트럴 그립 풀업,Neutral Grip Pullups,Bodyweight,3x4-6,60,,35
시즌 중,2,2,B1,하프닐링 덤벨 오버헤드 프레스,Half Kneeling DB Overhead Press,2-3 RIR,3x10yea,120,원문 단위 확인 전 잠금,35
시즌 중,2,2,B2,케이블 팔로프 프레스,Cable Pallof Press,2 RIR,3x8ea,60,,35
시즌 중,2,2,C1,케이블 외회전,Cable External Rotations,3-4RIR,3x12ea,60,,35
시즌 중,2,2,C2,어깨 내회전 등척성 버티기,Shoulder Internal Rotation Iso,Near Maximal,3x10seconds ea,60,,35
시즌 중,3,2,1,푸시업 자세 출발 질주,Pushup Sprint Starts,Near Maximal,2x15yds ea,90,,35
시즌 중,3,2,2,메디신볼 스텝 비하인드 스쿱 토스,Medball Step Behind Scoop Toss,6-8lbs,2x3ea,60,,35
시즌 중,3,2,3,더블 하이덴 후 질주,Double Heiden to Sprint,Near Maximal,2x10yds ea,90,,35
시즌 중,3,2,4,하프닐링 메디신볼 슬램 후 더블 하이덴,HK Medball Slam to Double Heiden,6-8lbs,2x2ea,60,,35
시즌 중,3,2,A1,랜드마인 레터럴 런지,Landmine Lateral Lunge,2-3 RIR,3x5ea,120,,35
시즌 중,3,2,A2,뉴트럴 그립 풀업,Neutral Grip Pullups,Bodyweight,3x4-6,60,,35
시즌 중,3,2,B1,하프닐링 덤벨 오버헤드 프레스,Half Kneeling DB Overhead Press,2-3 RIR,3x10yea,120,원문 단위 확인 전 잠금,35
시즌 중,3,2,B2,케이블 팔로프 프레스,Cable Pallof Press,2 RIR,3x8ea,60,,35
시즌 중,3,2,C1,케이블 외회전,Cable External Rotations,3-4RIR,3x12ea,60,,35
시즌 중,3,2,C2,어깨 내회전 등척성 버티기,Shoulder Internal Rotation Iso,Near Maximal,3x10seconds ea,60,,35
시즌 중,4,2,1,푸시업 자세 출발 질주,Pushup Sprint Starts,Near Maximal,3x15yds ea,90,,35
시즌 중,4,2,2,메디신볼 스텝 비하인드 스쿱 토스,Medball Step Behind Scoop Toss,6-8lbs,2x4ea,60,,35
시즌 중,4,2,3,더블 하이덴 후 질주,Double Heiden to Sprint,Near Maximal,3x15yds ea,90,,35
시즌 중,4,2,4,하프닐링 메디신볼 슬램 후 더블 하이덴,HK Medball Slam to Double Heiden,6-8lbs,3x2ea,60,,35
시즌 중,4,2,A1,랜드마인 레터럴 런지,Landmine Lateral Lunge,2-3 RIR,4x5ea,120,,35
시즌 중,4,2,A2,뉴트럴 그립 풀업,Neutral Grip Pullups,Bodyweight,3x6-8,60,,35
시즌 중,4,2,B1,하프닐링 덤벨 오버헤드 프레스,Half Kneeling DB Overhead Press,2-3 RIR,3x8ea,120,,35
시즌 중,4,2,B2,케이블 팔로프 프레스,Cable Pallof Press,2 RIR,3x6ea,60,,35
시즌 중,4,2,C1,케이블 외회전,Cable External Rotations,3-4RIR,3x12ea,60,,35
시즌 중,4,2,C2,어깨 내회전 등척성 버티기,Shoulder Internal Rotation Iso,Near Maximal,3x10seconds ea,60,,35
시즌 중,5,2,1,푸시업 자세 출발 질주,Pushup Sprint Starts,Near Maximal,3x15yds ea,90,,35
시즌 중,5,2,2,메디신볼 스텝 비하인드 스쿱 토스,Medball Step Behind Scoop Toss,6-8lbs,2x4ea,60,,35
시즌 중,5,2,3,더블 하이덴 후 질주,Double Heiden to Sprint,Near Maximal,3x15yds ea,90,,35
시즌 중,5,2,4,하프닐링 메디신볼 슬램 후 더블 하이덴,HK Medball Slam to Double Heiden,6-8lbs,3x2ea,60,,35
시즌 중,5,2,A1,랜드마인 레터럴 런지,Landmine Lateral Lunge,2-3 RIR,4x5ea,120,,35
시즌 중,5,2,A2,뉴트럴 그립 풀업,Neutral Grip Pullups,Bodyweight,3x6-8,60,,35
시즌 중,5,2,B1,하프닐링 덤벨 오버헤드 프레스,Half Kneeling DB Overhead Press,2-3 RIR,3x8ea,120,,35
시즌 중,5,2,B2,케이블 팔로프 프레스,Cable Pallof Press,2 RIR,3x6ea,60,,35
시즌 중,5,2,C1,케이블 외회전,Cable External Rotations,3-4RIR,3x12ea,60,,35
시즌 중,5,2,C2,어깨 내회전 등척성 버티기,Shoulder Internal Rotation Iso,Near Maximal,3x10seconds ea,60,,35
시즌 중,6,2,1,푸시업 자세 출발 질주,Pushup Sprint Starts,Near Maximal,2x15yds ea,90,,35
시즌 중,6,2,2,메디신볼 스텝 비하인드 스쿱 토스,Medball Step Behind Scoop Toss,6-8lbs,2x2ea,60,,35
시즌 중,6,2,3,더블 하이덴 후 질주,Double Heiden to Sprint,Near Maximal,2x10yds ea,90,,35
시즌 중,6,2,4,하프닐링 메디신볼 슬램 후 더블 하이덴,HK Medball Slam to Double Heiden,6-8lbs,2x1ea,60,,35
시즌 중,6,2,A1,랜드마인 레터럴 런지,Landmine Lateral Lunge,2-3 RIR,2x5ea,120,,35
시즌 중,6,2,A2,뉴트럴 그립 풀업,Neutral Grip Pullups,Bodyweight,2x6-8,60,,35
시즌 중,6,2,B1,하프닐링 덤벨 오버헤드 프레스,Half Kneeling DB Overhead Press,2-3 RIR,2x8ea,120,,35
시즌 중,6,2,B2,케이블 팔로프 프레스,Cable Pallof Press,2 RIR,2x6ea,60,,35
시즌 중,6,2,C1,케이블 외회전,Cable External Rotations,3-4RIR,2x12ea,60,,35
시즌 중,6,2,C2,어깨 내회전 등척성 버티기,Shoulder Internal Rotation Iso,Near Maximal,3x10seconds ea,60,,35
시즌 중,1,3,1,측면 기초 홉,RHS (lateral),Moderate,2x5yds ea,60,약어·거리 확인,36
시즌 중,1,3,2,셔플 5-10-5,Shuffle 5-10-5,Near Maximal,2x1ea,120,,36
시즌 중,1,3,3,셔플 후 질주,Shuffle to Sprint,Near Maximal,2x20yds ea,90,,36
시즌 중,1,3,4,45도 바운드,45degree Bounds,Near Maximal,2x3ea,60,,36
시즌 중,1,3,A1,트랩바 데드리프트,Trapbar Deadlift,2RIR,3x5,120,,36
시즌 중,1,3,A2,데드버그,Deadbugs,Bodyweight,3x6ea,60,,36
시즌 중,1,3,B1,하프닐링 랜드마인 프레스,Half Kneeling Landmine Press,2RIR,3x6ea,90,,36
시즌 중,1,3,B2,덤벨 불가리안 스플릿 스쿼트,DB Bulgarian Split Squats,2-3RIR,3x8ea,90,,36
시즌 중,1,3,C1,하프닐링 하이 케이블 로우,Half Kneeling High Cable Row,2RIR,3x8ea,60,,36
시즌 중,1,3,C2,엎드려 T 자세 버티기,Prone T Holds,Bodyweight,3x20s ea,60,,36
시즌 중,2,3,1,측면 기초 홉,RHS (lateral),Moderate,2x5yds ea,60,약어·거리 확인,36
시즌 중,2,3,2,셔플 5-10-5,Shuffle 5-10-5,Near Maximal,2x1ea,120,,36
시즌 중,2,3,3,셔플 후 질주,Shuffle to Sprint,Near Maximal,2x20yds ea,90,,36
시즌 중,2,3,4,45도 바운드,45degree Bounds,Near Maximal,2x3ea,60,,36
시즌 중,2,3,A1,트랩바 데드리프트,Trapbar Deadlift,2RIR,3x5,120,,36
시즌 중,2,3,A2,데드버그,Deadbugs,Bodyweight,3x6ea,60,,36
시즌 중,2,3,B1,하프닐링 랜드마인 프레스,Half Kneeling Landmine Press,2RIR,3x6ea,90,,36
시즌 중,2,3,B2,덤벨 불가리안 스플릿 스쿼트,DB Bulgarian Split Squats,2-3RIR,3x8ea,90,,36
시즌 중,2,3,C1,하프닐링 하이 케이블 로우,Half Kneeling High Cable Row,2RIR,3x8ea,60,,36
시즌 중,2,3,C2,엎드려 T 자세 버티기,Prone T Holds,Bodyweight,3x20s ea,60,,36
시즌 중,3,3,1,측면 기초 홉,RHS (lateral),Moderate,2x5yds ea,60,약어·거리 확인,36
시즌 중,3,3,2,셔플 5-10-5,Shuffle 5-10-5,Near Maximal,2x1ea,120,,36
시즌 중,3,3,3,셔플 후 질주,Shuffle to Sprint,Near Maximal,2x20yds ea,90,,36
시즌 중,3,3,4,45도 바운드,45degree Bounds,Near Maximal,2x3ea,60,,36
시즌 중,3,3,A1,트랩바 데드리프트,Trapbar Deadlift,2RIR,3x5,120,,36
시즌 중,3,3,A2,데드버그,Deadbugs,Bodyweight,3x6ea,60,,36
시즌 중,3,3,B1,하프닐링 랜드마인 프레스,Half Kneeling Landmine Press,2RIR,3x6ea,90,,36
시즌 중,3,3,B2,덤벨 불가리안 스플릿 스쿼트,DB Bulgarian Split Squats,2-3RIR,3x8ea,90,,36
시즌 중,3,3,C1,하프닐링 하이 케이블 로우,Half Kneeling High Cable Row,2RIR,3x8ea,60,,36
시즌 중,3,3,C2,엎드려 T 자세 버티기,Prone T Holds,Bodyweight,3x20s ea,60,,36
시즌 중,4,3,1,측면 기초 홉,RHS (lateral),Moderate,2x5yds ea,60,약어·거리 확인,36
시즌 중,4,3,2,셔플 5-10-5,Shuffle 5-10-5,Near Maximal,3x1ea,120,,36
시즌 중,4,3,3,셔플 후 질주,Shuffle to Sprint,Near Maximal,3x20yds ea,90,,36
시즌 중,4,3,4,45도 바운드,45degree Bounds,Near Maximal,2x4ea,60,,36
시즌 중,4,3,A1,트랩바 데드리프트,Trapbar Deadlift,2RIR,4x5,120,,36
시즌 중,4,3,A2,데드버그,Deadbugs,Bodyweight,3x6ea,60,,36
시즌 중,4,3,B1,하프닐링 랜드마인 프레스,Half Kneeling Landmine Press,2RIR,3x6ea,90,,36
시즌 중,4,3,B2,덤벨 불가리안 스플릿 스쿼트,DB Bulgarian Split Squats,2-3RIR,3x8ea,90,,36
시즌 중,4,3,C1,하프닐링 하이 케이블 로우,Half Kneeling High Cable Row,2RIR,3x6ea,60,,36
시즌 중,4,3,C2,엎드려 T 자세 버티기,Prone T Holds,Bodyweight,3x25s ea,60,,36
시즌 중,5,3,1,측면 기초 홉,RHS (lateral),Moderate,2x5yds ea,60,약어·거리 확인,36
시즌 중,5,3,2,셔플 5-10-5,Shuffle 5-10-5,Near Maximal,3x1ea,120,,36
시즌 중,5,3,3,셔플 후 질주,Shuffle to Sprint,Near Maximal,3x20yds ea,90,,36
시즌 중,5,3,4,45도 바운드,45degree Bounds,Near Maximal,2x4ea,60,,36
시즌 중,5,3,A1,트랩바 데드리프트,Trapbar Deadlift,2RIR,4x5,120,,36
시즌 중,5,3,A2,데드버그,Deadbugs,Bodyweight,3x6ea,60,,36
시즌 중,5,3,B1,하프닐링 랜드마인 프레스,Half Kneeling Landmine Press,2RIR,3x6ea,90,,36
시즌 중,5,3,B2,덤벨 불가리안 스플릿 스쿼트,DB Bulgarian Split Squats,2-3RIR,3x8ea,90,,36
시즌 중,5,3,C1,하프닐링 하이 케이블 로우,Half Kneeling High Cable Row,2RIR,3x6ea,60,,36
시즌 중,5,3,C2,엎드려 T 자세 버티기,Prone T Holds,Bodyweight,3x25s ea,60,,36
시즌 중,6,3,1,측면 기초 홉,RHS (lateral),Moderate,2x5yds ea,60,약어·거리 확인,36
시즌 중,6,3,2,셔플 5-10-5,Shuffle 5-10-5,Near Maximal,2x1ea,120,,36
시즌 중,6,3,3,셔플 후 질주,Shuffle to Sprint,Near Maximal,2x20yds ea,90,,36
시즌 중,6,3,4,45도 바운드,45degree Bounds,Near Maximal,2x3ea,60,,36
시즌 중,6,3,A1,트랩바 데드리프트,Trapbar Deadlift,2RIR,3x5,120,,36
시즌 중,6,3,A2,데드버그,Deadbugs,Bodyweight,2x6ea,60,,36
시즌 중,6,3,B1,하프닐링 랜드마인 프레스,Half Kneeling Landmine Press,2RIR,2x6ea,90,,36
시즌 중,6,3,B2,덤벨 불가리안 스플릿 스쿼트,DB Bulgarian Split Squats,2-3RIR,2x8ea,90,,36
시즌 중,6,3,C1,하프닐링 하이 케이블 로우,Half Kneeling High Cable Row,2RIR,2x6ea,60,,36
시즌 중,6,3,C2,엎드려 T 자세 버티기,Prone T Holds,Bodyweight,2x25s ea,60,,36
`;
