import { RewardOffer, dayKey, newItem } from './WorkspaceModel';
import type { Item, Workspace } from './WorkspaceModel';

export class RewardQuote {
  requestId: number = 0;
  rewardId: number = 0;
  revision: number = 0;
  title: string = '';
  cost: number = 0;
}
export function defaultReward(): RewardOffer {
  const reward=new RewardOffer();
  reward.title='休息 5 分钟';
  reward.cost=5;
  return reward;
}
export function availableRewards(data: Workspace): RewardOffer[] {
  return [defaultReward(),...(data.rewardCatalog ?? [])];
}
function customReward(data: Workspace,id: number,expected: number): RewardOffer {
  const row=(data.rewardCatalog ?? []).find(r=>r.id===id);
  if (!row || row.revision!==expected) throw Error('奖励已变化，请重新选择。');
  return row;
}
export function saveRewardOffer(data: Workspace,id: number,revision: number,title: string,detail: string,cost: string): void {
  const price=Number(cost);
  if (!title.trim() || title.trim().length>100 || detail.length>500 || !/^[1-9][0-9]{0,6}$/.test(cost) ||
    !Number.isSafeInteger(price) || price>1000000) throw Error('请填写有效名称、说明和兑换积分（1–1000000）。');
  if (!data.rewardCatalog) data.rewardCatalog=[];
  let row: RewardOffer;
  if (id===0) {
    if (data.rewardCatalog.length>=100) throw Error('最多保存 100 个自定义奖励。');
    row=new RewardOffer();
    row.id=data.nextId++;
    data.rewardCatalog.push(row);
  } else {
    row=customReward(data,id,revision);
  }
  row.title=title.trim();
  row.detail=detail.trim();
  row.cost=price;
  row.revision++;
}
export function toggleRewardOffer(data: Workspace,id: number,revision: number): void {
  const row=customReward(data,id,revision);
  row.active=!row.active;
  row.revision++;
}
function eligibleOffer(data: Workspace,id: number): RewardOffer {
  const row=availableRewards(data).find(r=>r.id===id);
  if (!row || !row.active || !Number.isSafeInteger(row.cost) || row.cost<1 || row.cost>1000000)
    throw Error('奖励不再可用。');
  if (data.points<row.cost) throw Error('积分不足。');
  return row;
}
export function quoteReward(data: Workspace,id: number): RewardQuote {
  const row=eligibleOffer(data,id);
  const quote=new RewardQuote();
  quote.requestId=data.nextId;quote.rewardId=id;quote.revision=row.revision;quote.title=row.title;quote.cost=row.cost;
  return quote;
}
export function commitReward(data: Workspace,quote: RewardQuote,now: number): Item {
  const seen=data.rewards.find(r=>r.id===quote.requestId && r.rewardRedeemedAt!==undefined);
  if (seen) {
    if (seen.redemptionRewardId!==quote.rewardId || seen.title!==quote.title || seen.rewardCost!==quote.cost)
      throw Error('不能重复使用旧兑换确认。');
    return seen;
  }
  if (data.nextId!==quote.requestId) throw Error('奖励状态已变化，请重新确认。');
  const row=eligibleOffer(data,quote.rewardId);
  if (row.revision!==quote.revision || row.cost!==quote.cost || row.title!==quote.title)
    throw Error('奖励内容或价格已变化，请重新确认。');
  if (!Number.isSafeInteger(now) || now<=0) throw Error('兑换时间无效。');
  const record=newItem(data,row.title,row.cost.toString()+' 积分',dayKey(new Date(now)));
  record.redemptionRewardId=row.id;
  record.rewardCost=row.cost;
  record.rewardRedeemedAt=now;
  data.points-=row.cost;
  data.rewards.unshift(record);
  if (data.rewards.length>200) data.rewards.length=200;
  return record;
}
