-- 암케어 단계(강화 / 보통 / 회복) — 맞춤 루틴이 단계마다 운동을 고른다(lib/armcare/routine.ts ArmcareTier). 더하기만, 비워 둘 수 있다.
ALTER TABLE "ExerciseVideo" ADD COLUMN "armcareTier" TEXT;
