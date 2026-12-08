import { shiftDay, validDay } from './WorkspaceModel';
import type { Item } from './WorkspaceModel';

export function isCardDue(card: Item, today: string): boolean {
  return validDay(today) && validDay(card.date) && card.date <= today &&
    (!card.lastReviewDay || card.lastReviewDay < today);
}
export function reviewRevision(card: Item): number { return card.reviewRevision ?? 0; }
export function moveReview(card: Item, expected: number, target: string, today: string): void {
  if (reviewRevision(card) !== expected) throw Error('这张卡已变化，请重新选择。');
  if (!validDay(today) || !validDay(target) || target < today) throw Error('请选择今天或之后的日期。');
  if (card.lastReviewDay && target <= card.lastReviewDay) throw Error('已评分当天不可再次排入复习。');
  if (target === card.date) return;
  card.date=target;
  card.reviewRevision=expected+1;
}
export function gradeReview(card: Item, expected: number, remembered: boolean, today: string): void {
  if (reviewRevision(card) !== expected || !isCardDue(card,today)) throw Error('这张卡未到期或今天已评分。');
  const streak=remembered ? Math.min(1000000,card.checks+1) : 0;
  const next=shiftDay(today,remembered ? Math.min(30,Math.pow(2,streak-1)) : 1);
  if (!validDay(next)) throw Error('下次日期超出范围。');
  card.checks=streak;
  card.date=next;
  card.lastReviewDay=today;
  card.reviewRevision=expected+1;
}
