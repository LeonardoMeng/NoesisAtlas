import type { EvidenceRecord, Point } from '@noesis/core'

const points: Point[] = [
  { id: 'vectors', title: '向量与点积', domain: '数学基础', order: 1 },
  { id: 'linear-regression', title: '线性回归', domain: '机器学习', order: 2, prerequisites: ['vectors'] },
  { id: 'logistic-regression', title: '逻辑回归', domain: '机器学习', order: 3 },
  {
    id: 'attention',
    title: '注意力机制',
    domain: 'Transformer 与大模型',
    order: 4,
    keyPoints: [{ title: 'Query, Key and Value' }, { title: 'Multi-Head Attention' }],
  },
  { id: 'rlhf', title: 'RLHF', domain: 'Transformer 与大模型', order: 5 },
  { id: 'ownership', title: 'Ownership' },
]

const evidence: EvidenceRecord[] = []

/** One unaided correct answer, unless `changes` says otherwise. */
function answered(
  pointId: string,
  layer: EvidenceRecord['layer'],
  daysAgo: number,
  changes: Partial<EvidenceRecord> = {},
): void {
  const id = `ev_${evidence.length + 1}`
  evidence.push({
    id,
    schemaVersion: 1,
    pointId,
    layer,
    question: 'A question',
    quotes: ['An answer'],
    outcome: 'correct',
    reason: 'Fixture',
    hint: 'none',
    form: 'explain',
    at: new Date(Date.now() - daysAgo * 86_400_000).toISOString(),
    sessionId: 'fixture',
    answerEventId: `answer-${id}`,
    source: 'chat',
    ...changes,
  })
}

function mastered(pointId: string, layer: EvidenceRecord['layer'], daysAgo: number): void {
  answered(pointId, layer, daysAgo + 1)
  answered(pointId, layer, daysAgo, { form: 'recall' })
}

mastered('vectors', 'L1', 5)
mastered('vectors', 'L2', 5)
mastered('linear-regression', 'L1', 4)
mastered('linear-regression', 'L2', 4)
mastered('linear-regression', 'L4', 4)
answered('linear-regression', 'L3', 4)
answered('linear-regression', 'L3', 4, { form: 'calculate' })
mastered('logistic-regression', 'L1', 16)
answered('attention', 'L1', 1)
answered('attention', 'L3', 1, {
  outcome: 'incorrect',
  misconception: '以为除以 d_k 的平方根是为了让权重加起来等于 1。',
})

/** One topic in every state Home can show. */
export const fixtureLearning = { points, evidence }
