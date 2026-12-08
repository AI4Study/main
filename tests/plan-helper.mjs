// 假模型会先收到「筛选章节并固定要求」的计划调用；各测试在 fetcher 开头加一行即可，其余提示词照旧作答。
import fs from 'node:fs';
import {parseLearningSummary,findSections} from '../src/engine/learning-summary.mjs';

const sections=parseLearningSummary(fs.readFileSync(new URL('../src/prompts/learning-summary.md',import.meta.url),'utf8'));
export const isPlanPrompt=prompt=>String(prompt).startsWith('你是本轮回答的要求制定者。');
export const planReply=(titles=['全局五 知识联想与探索机制'],requirements=['讲清本轮问题的关键关系，并说明成立条件'],connection='')=>JSON.stringify({sections:findSections(sections,titles).map(section=>section.id),requirements,connection});
export const planResponse=(titles,requirements,connection)=>Response.json({choices:[{message:{content:planReply(titles,requirements,connection)}}]});
