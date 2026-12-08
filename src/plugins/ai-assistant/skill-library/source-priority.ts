/** Authored skill guidance. It neither schedules tasks nor merges business fields in the engine. */
export const SOURCE_PRIORITY_GUIDE='逐项合并同一对象的资料时，先定位当前任务指定的主来源及其真实ID、修订和用途。当前已发布上游包含该字段时，旧轮次本卡成果只能作对照，不能覆盖新上游；只有上游确实没有该字段时，才按技能允许的范围保留旧成果补充。不要按资料出现顺序、旧报告的自称或跨节点修订号大小决定优先级。明确指定保留的人工修改与当前上游冲突时，列出冲突并按任务核对，不能悄悄回滚。审查一致性必须连接被检成果与对应依据；缺少对照资料就报告缺项，不能仅凭被检稿自证正确。';
