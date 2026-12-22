# 验证记录与复现边界

## PARALLEL-VERIFICATION-0291

负责人授权按ADR-0291优化执行拓扑和通知，保留全部覆盖、原预算、零重试和分支保护。已执行本机typecheck、lint、治理/目录/知识/架构检查及24项交付流程定向测试；完整托管list清单正常生成。远程全量并行、缓存、main复用、文档增量、完成通知与耗时仍待实测，本记录不预填达标。当前实现不改变产品运行时、协议、文件格式或生产资源。

## delivery-reuse-20261221

负责人明确授权优化提交/发布编排且不得降低门禁，按[ADR-0290](../ADR-0290-VERIFIED-DELIVERY-REUSE.md)执行。范围仅工程工具、CI、生成物归属和流程指引；不改产品代码或用户资料。计划验证正反例、PR完整CI、main精确Git树复用、原成品准备及分支保护读回。实际结果在完成后追加，不将计划写作通过。

本机定向15/15通过，覆盖完整包、缺阶段、跳过/过期证据、修改/删除/重复/越界文件、错误运行来源/attempt/环境、弱化工作流、输入在暂存及提交前后保持同字节身份、压缩包越界/符号链接拒绝及30至300秒退避。首次ZIP测试发现Windows标准库在写入时规范化反斜杠，夹具改为写真实原始ZIP成员；提取器校验orig_filename，15项重新通过。类型、lint、治理10项负例、目录/知识及1728项完整单元检查通过。这部分仅证明本机结果；远程完整执行/严格复用模式、run/attempt、来源和成品SHA由必需检查的step summary、architecture验收附件的delivery.json及原始验收包记录，不能以本机检查代替。

首次PR运行50778259169在catalog阶段拒绝fresh checkout的缺失artifacts链接，未进入浏览器检查，失败保留。生成输出在唯一verification配置中明确声明；知识检查只允许这些构建输出在源码检出时缺失，未知文件/链接继续拒绝，后续构建、完整file://及包摘要要求不变。补充知识检查正反例4/4；实际复制无任何artifacts的源码树，49份知识文档、290份ADR和1项技能校验通过。README、开发及部署说明同步至原成品复用入口，避免继续按旧说明重复执行。

冻结前补充跨检出行尾的工作流身份验证，改从Git规范内容计算身份，避免Windows的CRLF造成同树CI包误拒绝。相关定向检查现为16/16，类型和修改文件lint通过。前一运行由新提交取代后取消，不作为通过证据；最终有效CI以精确提交的机器记录为准。

运行50780014243在单元阶段发现插件生命周期测试仍读取构建后的规则副本，失败不计通过。生命周期测试与注册审计改读Git权威public规则原料，不更改数据或断言。在无artifacts的源码副本中实际执行30个生命周期场景和托管/便携注册审计通过，网络请求为0。完整门槛升至1729项单元，保持457托管、243便携和4性能；单元报告补充失败进程的有界stderr，避免后续只能看到笼统文件失败而重复排查。

运行50946728628为1728/1729，SQLite恢复用例报statement finalized。CI同版Node22.13强制GC内存复现同样错误；修复游标持有语句生命周期，保留流式与原恢复断言，新增GC回归使最低单元门槛为1730。不是取消检查或自动重试失败。

## publish-current-20261218

负责人授权提交发布、远程CI及main必需检查，随后明确授权新建当前控制库并切换、不保留旧控制库。按[ADR-0289](../ADR-0289-CURRENT-CONTROL-RELEASE.md)执行，审查入口为[PR #1](https://github.com/ytenglee90/Echo-8/pull/1)。最终提交、完整远程验收、分支保护读回及实际拒绝、正式Worker、线上冒烟和数据库退役结果，以[正式发布页](https://github.com/ytenglee90/Echo-8/releases/tag/architecture-gates-20261218)及其机器验收附件为唯一发布记录；发布页只在这些检查全部成功后公开。

已保留的真实问题与修正：Node 22架构检查缺少显式去类型参数；按序覆写成果的迟到校验误判；Chromium离页保护阻止故意崩溃导航；Linux将外部浏览器根路径错误重写为文件系统相对路径。分别保留失败、定向复现及修正验证，协作86项通过，三段修订链与人工改动负例通过，故意崩溃5次及账户偏好并发8项通过。Linux冷启动[失败运行](https://github.com/ytenglee90/Echo-8/actions/runs/50457917460)读取到共享外壳分块500原文，明确绝对路径后[定向启动通过](https://github.com/ytenglee90/Echo-8/actions/runs/50458147028)；临时诊断工作流和脚本已删除。

此前最终报告如实拒绝了242通过、1跳过的便携profile，没有将其记为达标。交付书用例现改为用当前内核生成45项已完成任务的合成书，重开确认不重放，再在真实file://执行原45卡完成及零模型网络请求断言；定向1/1通过。不再依赖本机环境变量、个人书或旧版本样本。随后完整11阶段必须针对最终源码重新执行，不复用旧fingerprint的结果。当前生产新库schema 4及字段已只读核对，旧库删除须在新主站绑定和行为验证成功后执行。

详细本机原始日志在忽略目录test-results/publish-current，失败和被替代的运行分开保留；远程最终证据随成功CI上传。完整运行中任一失败、跳过、源码变化或成品摘要不符仍阻止发布，性能预算、原用例和全部适用项保持。

后续全量还拒绝了偶发没有真实崩溃事件的导航方案，不能用早先短测5/5代替该结果。最终触发改为终止独立Chromium实例的renderer PID，强制验证真实crash事件，账户偏好并发重复16/16通过；再次进入全量。远程视觉失败经逐图核对为已退役指南/控件的Linux旧基准，实际画面与当前Windows验收界面一致，仅同步该张基准且保持像素容差。CI按2个托管worker分配资源，保留全部任务、14并发启动、67次流程调用与全部预算，并将条件重试改为0；与本机完整流水线分别记录最终结果。

该触发方式的后续全量455/456通过，剩余失败发生于已收到真实crash事件后显式detach浏览器级CDP会话的内部断言。改为由专用浏览器finally统一关闭会话，保留全部恢复及原生写入断言；与账户偏好并发重复16/16通过。失败日志和trace单独保留，最终11阶段仍须重新完整通过。

发布期间Linux门禁进一步拒绝了长文本输入和14会话启动超限。本机独占采样保留原始CPU/布局轨迹，确认大DOM布局，以及旧Worker载荷校验拒绝当前rules请求后静默回主线程编译。修正唯一任务入口并拒绝旧字段，取消真实Worker失败后的主线程回退；非活动段落采用Chromium可见内容布局。性能快照原会强制展开离屏段落，故只在性能profile关闭DOM快照，仍保留调用/网络trace、失败截图及原预算。定向4/4通过（27.5秒），包含14页真实纠错Worker成功回执、完整正文、全段复制、首尾跳转及编辑撤销；纠错单元25/25通过，新增当前Worker正反例1项，最终单元基数1719。逐模块矩阵为纠错插件和任务装配层追加这些强制证据，适用/N/A分类未变。

另一[远程失败](https://github.com/ytenglee90/Echo-8/actions/runs/50708124456)停在文本框双击：输入轨迹记录双击按100%旧投影发出，聚焦命令随后才使画布达到140%。新增真实矩阵就绪断言后再交互，原内联编辑与样式检查保持；该失败没有计入通过。本机上一轮1718单元、456托管和4性能已执行通过，但因Linux问题待修正而停止在便携阶段，完整通过仍以最终冻结源码的11阶段结果为准。

真实Worker回执后续核查还发现默认规则文件头混用了资源更新版本4与规则语法版本3，导致默认启动的一条格式诊断。原回执及问题保留；修正文件头，并将14会话强制条件补为编译成功且诊断为空，不把带警告的默认规则编译视为完整验收。最终报告仍对这次修正后的源码重新执行。

e86ec18本机1719单元、456托管、4性能通过，便携242/243；剩余崩溃用例在新建页面时内部断言，短测16/16仍不能代替全量。核对Playwright官方问题44253、修复132be89及v1.64.0源码后，确认1.63的崩溃后迟到截图回执会产生相同无堆栈断言；此前与CDP收尾的关联不是最终因果。现将原测试依赖精确升级到1.64.0，保留完整截图、DOM快照、真实renderer终止、恢复与二次崩溃断言；不手改依赖文件、不加重试或延时。只安装对应Chromium，冻结升级后的源码重新验收。

升级后已定向执行：便携真实崩溃恢复16/16；托管崩溃与两张原视觉基准3/3，未改基准；性能4/4（29.2秒），14页原5秒预算内启动、真实Worker成功且零诊断；TypeScript通过。e86ec18两次远程完整托管456/456通过，长文本性能也通过，仍因14会话启动超5秒而拒绝后续阶段。Linux启动分块对照仅作临时诊断，不计入正式11阶段；临时文件必须在最终发布前删除，随后按最终源码完整验收。

Linux正式主机的对照中，合并AI启动分块仍为约6–7秒，未采用；阶段采样显示存储仅18–60ms、插件总启动约0.7–0.9秒，内核模块却到约4.5秒才开始加载。将外壳装配拆为唯一ReadyApplication并与内核并行准备，保持两者都就绪后才展示真实书库。原恢复保护、新增外壳导入失败/重试及原两张视觉基准定向4/4通过，未改变基准或阈值；新增用例进入bootstrap矩阵，托管基数457，运行文件738。file://输入基准同步采用不强制离屏布局的测量设置，原时间预算保持。最终仍须Linux原14并发5秒及统一全量通过。

最新[Linux诊断](https://github.com/ytenglee90/Echo-8/actions/runs/50722368107)在2b1ce20源码上14会话全部低于原5秒（1.56–4.60秒）、零页面错误。仅拆外壳、压缩资源及普通modulepreload仍有超时；静态内核导入被原服务端隔离测试拒绝，已恢复浏览器动态工厂且未修改该断言。开发首文档用React preinitModule准备真实依赖图，内核构造和插件启动仍由原浏览器effect控制。开发初始应用依赖合为共享块，React独立，保留源码映射与名称；生产分块、可选插件按需入口和便携单文件保持。22项架构边界、1719项单元、原视觉与启动保护定向通过。诊断脚本/工作流已从发布源码删除；正式验收须对删除后的冻结源码运行唯一11阶段，真实Worker成功且零诊断仍为强制条件。

dd1ed3d本机最终11/11阶段通过（1719单元、457托管、243便携、4性能、69模块/574适用项），源码指纹f39c7678…、HTML SHA 8514a180…；该本机证据已单独归档。两次完整远程仍在14会话5秒门槛失败，457托管及其余3性能通过，不能发布。失败trace约6秒采集239帧；后续[同机采集对照](https://github.com/ytenglee90/Echo-8/actions/runs/50726100227)开启连续截图时长文同步中位20.2ms失败，关闭后16.4ms、四项全过。14会话两组均过（1.34–4.52秒及2.74–4.32秒），不将该对照过度解释为全部启动超时的唯一原因。性能与两项便携输入基准停止连续截图，保留调用trace及失败静态图，普通UI/崩溃取证保持。整套CI上限60分钟容纳实测21.7分钟托管及其余完整阶段，全部单项预算和零重试保持。临时对照文件再次从源码删除；下一轮冻结源码仍必须本机及远程完整通过。

11629e1的[PR完整验收](https://github.com/ytenglee90/Echo-8/actions/runs/50726904847)全部通过，HTML SHA 8514a180…与本机一致；但[push检查](https://github.com/ytenglee90/Echo-8/actions/runs/50726902221)长文同步P95为35.3ms、帧P95为105.2ms，457托管及另3性能通过，仍不发布。原始轨迹及当前主机18.1/29.0分钟托管差异均保留。CPU/DOM采样确认纠错装饰内输入导致全段遍历、末段外层替换和光标Range重建；投影快路现在精确校验前文、装饰、窗口起点和语义后只修复末段内部，保留块索引。只有原生光标文本与新普通片段严格匹配才保留其节点，确保新字符仍在原半开纠错范围外；其他输入继续完整规划。真实浏览器契约覆盖与全量投影相等、前文装饰变化及光标身份/偏移，定向通过。未采用无明显改善的CSS试验。本机同步P95定向12.9→7.0ms不代替远程原预算验收。

当前共享框架预打包的[Linux定向运行](https://github.com/ytenglee90/Echo-8/actions/runs/50745306108)四项全部通过：14会话1.31–3.01秒，26万字符同步P95 13.6ms、帧P95 57ms；真实Worker成功且零诊断和原文/撤销断言保持。实际首屏资源请求169→74。普通开发HMR另实测官方preamble初始化、服务端页面修改/恢复、同一浏览器文档及零页面错误；原源码按字节恢复。工具仅serve接入，RSC虚拟入口由Vite解析，React上下文共享，生产及便携构建不接入。当前Markdown投影契约及11项输入法/注释/格式/撤销定向回归通过。最后临时诊断工作流已归档并删除，最终完整验收必须针对下一冻结源码重新执行，前面的成功和失败均不替代该结果。

d12ec08本机完整11阶段及同源码普通HMR全部通过，源码指纹fdf9a8d2…、成品SHA 29bfcb1a…。收尾用git cat-file --filters复现Windows fresh checkout的两个生成文件被转CRLF（规则4768处、控制SQL11处），再生成会使无逻辑修改的原始字节指纹变化。已将两者固定LF，并将.gitattributes纳入指纹；真实Git检出过滤与生成器输出逐字节相同，生成前后全源码指纹不变。该门禁修正后的最终提交仍重新执行完整流水线，不能复用d12ec08的源码指纹。

## GOAL-COMPLETION-20261216



依据 [ADR-0277](../ADR-0277-ARCHITECTURE-GOAL-COMPLETION.md) 和本会话追加授权执行。延续上一批未提交工作，在修改前逐文件归档并读回校验 85 个已有变更文件，路径为忽略目录 local-data/maintenance/goal-completion-20261216/before/。沿用 Node 24.21.0、pnpm 11.19.0、宿主 Python 3.12 和 Chromium，仅在命令环境使用依赖预检 warn，未重装或修改依赖、锁文件、全局配置。

| 验收 | 实际结果 |
|---|---|
| typecheck / lint | 最新实现、测试及测量脚本均退出 0 |
| pnpm run test | 最终 1604/1604 项单元通过，另含 3 项工程检查器、10 项 Python 编排回归和双入口注册审计；网络请求 0 |
| test:e2e | Chromium 451/451，4 workers，零重试、零跳过；包含 3 项新增外壳/真实存储验收；空字符串游标上界补充后单独复验 1/1 |
| 原性能门禁 | 2000 节点、1600 连线、2000 万字符场景 1/1，通过原预算；打开 2186 ms，全选 160 ms，打开编辑器 218 ms，输入断言 194 ms |
| build / build:portable | 均退出 0；默认生产路由无测试夹具；HTML 源码重建为 3,710,007 字节 |
| 输入响应对照 | 旧 HEAD 成品与新成品顺序实测，每档 3 次预热、12 次插入至下一帧样本；20,000 单元中位 33.8→28.7 ms，262,132 单元 391.8→326.0 ms，分别下降约 15%/17% |
| test:portable | 新成品真实 file:// 239/239，4 workers，零重试、零跳过；合成书 synthetic-45.e8 覆盖额外交付书场景 |

真实 IndexedDB 与磁盘 SQLite 运行相同存储契约：克隆隔离、跨存储原子批写、不可克隆值/错误身份、提交前取消、UTF-16 键序、有界游标及异常回滚、关闭重开。共同内核用例保留正文、未知插件记录/描述符、个人偏好及撤销历史，验证同毫秒和时钟回拨的接纳顺序、损坏备份拒绝和另一份有效备份可恢复。两个实现均通过。新增序号和水位仅属于本机恢复元数据，旧记录保持兼容路径；降级前须完成新版本检查点，见 ADR-0277。

末次适配器审查复现 V8 将 Blob 克隆为普通空对象，SQLite 已在 SQL 接纳前递归拒绝不支持的宿主值，新增嵌套 Map/Blob 整批拒绝回归通过；该 Node 适配器未进入浏览器 bundle，已独立搜索新 HTML 确认不含 Node SQLite 模块和测试夹具。该保护后完整复验 1604/1604、类型和 lint 均通过。规则、产品依赖和锁文件无新增修改。

两套真实外壳布局在相同活内核切换，比较文档、历史、身份，验证焦点/选区、继续输入、撤销、保存、命令面板与插件停用/重新启用。组合输入期间延后布局替换。本轮首个外壳用例揭露书库视图重建后错误复显，修复为从插件查询当前状态，并保持同一状态查询与广播间的竞态保护。输入法用例是浏览器组合事件，不冒充系统原生输入法。

迁移 155 处关键正文 SDK 请求及共享 UI 目录读取，覆盖 24 个键。首轮全量 29 项失败分别来自旧测试上下文缺少新 SDK 别名与日志夹具仍直接注入原生数据库；已补完整转发及适配器，不改变产品权限或降低断言，64 项定向和最终全量均通过。早期节点恢复夹具传入错误文件载荷、ADR 行格式、Node strip-only 参数属性及游标空上界等失败分别保留在 test-results/goal-completion-* 日志，修复后复验。类型门禁拒绝可选 ID 混入数组、缺失源修订和自行声明结果，运行时动态工具仍校验参数。

HTML SHA-256 `627395c39344bd223515b5a303950f9bf5fac4d26b26488738e999161603d528`；规则 SHA-256 `de6a2fcbafa11f7ef01cfe08996cb63d0d0c4d8479d761efb2d5eb69159e927a`。已独立读回并与 artifacts/SHA256SUMS.txt 核对。保留既有单 HTML 体积和 Vinext 静态分类提示。

输入对照使用同一 Chromium 进程、相同视口、Markdown/Unicode 合成正文和普通命令队列屏障，未与其他浏览器回归并发。复现命令：`node --experimental-strip-types scripts/measure-editor-input.ts <baseline.html> <candidate.html>`。旧成品来自 68528ab 的 HEAD，新成品包含 ADR-0276/0277 两轮改动，不能把全部改善单独归因于后一轮。原始 48 个有效样本见 test-results/goal-completion-editor-input-comparison.json；结果没有未捕获页面错误或外部请求。26 万窗口仍有 326 ms 输入阻塞，不把计数路径 8 倍改善说成端到端 8 倍或已达到逐帧输入。D08 保留后续 DOM/Markdown 投影优化条件。已核实并只结束本轮 3063 服务及其子进程。

本轮将 UI 替换和本地基础设施替换从机制声明推进到真实替代实现验收。十项目标都应按对应场景持续验证，不能声称对任意外壳、数据库或供应商无限兼容。非正文旧协议、病理 Unicode 容量、真实原生授权及云厂商生产切换仍按实际需求跟踪。

十项目标的当前证据按下表收口；“有证据”限已声明的应用场景，不能替代未来变更的再验收。

| 目标 | 本轮交付后的可复验证据 |
|---|---|
| 01 核心可演进 | 内核未导入业务实现；存储实现可从构造参数替换，现有插件/内核契约及旧历史回归通过 |
| 02 接口相对稳定 | 24 项关键正文契约推导请求和结果，旧运行时调用保留，非法参数、源修订及权限拒绝回归通过 |
| 03 业务可插拔 | 原生命周期/缺失插件/旧历史套件与新外壳停用重启回归通过，停止后资源释放 |
| 04 能力可组合 | 跨所有者计划的原子提交、取消、缺失能力和过期来源在既有全量回归中通过 |
| 05 操作可复用 | 普通编辑/增量计划/追加计划共享规划，格式、注释锚点和线性撤销等价；公共动作/快捷键注册审计通过 |
| 06 状态可协调 | 未保存输入 guard、组合输入延后换壳、文件身份队列、安装租约及单调日志恢复通过 |
| 07 UI 可替换 | 两套完整布局在同一活内核切换，文档/历史/身份相同，焦点/输入/键盘/保存接续通过 |
| 08 数据可迁移 | 原旧书/未知插件往返及新双后端恢复、损坏备份拒绝、有效备份恢复通过；本机水位版本显式校验 |
| 09 基础设施可替换 | 真实 IndexedDB 与磁盘 SQLite 共同契约、持久确认及重启恢复通过；云厂商替换没有被推定通过 |
| 10 架构可验证 | 类型负例、AST 边界、治理/目录/检查器负例及实际托管、便携、性能门禁共同约束 |

## GOAL-HARDENING-20261216

按本会话明确授权执行 ADR-0276。所有数据使用合成夹具，未操作线上账户或个人书籍。Node 24.21.0；Python 使用宿主自带 3.12 运行时。pnpm 的本机虚拟存储设置不一致，本轮仅在命令环境将依赖预检设为 warn，复用已安装依赖，不修改锁文件或全局配置、不自动重装。

最终类型、lint、治理、目录、单元、托管、性能、构建及便携全量均已通过。单元失败定位为助手权限包装未显式转发新增能力入口，现统一类型、动态和旧入口的权限路径并补私有来源拒绝回归；不能把它记成单纯夹具缺失。同步修订动态调用测试夹具及部署版本 9→10 兼容断言后，首次全量单元 1595/1595 通过。追加正文等价、当前资源及旧表并发迁移回归后，最终全量 1598/1598 通过，助手定向 129/129 通过。

首轮托管 447/448 通过，RGB 连续输入后立即确认保存了旧渲染值。新增同一任务内输入与确认回归，原代码稳定失败，palette 使用最新临时输入后通过；没有延长超时、重试或更新快照。故障输入夹具曾误选系统节点及多处 alert，修正定位后，9 个输入恢复/浮窗场景通过。正文计划与普通编辑在格式、注释锚点和撤销/重做上等价的独立回归已通过。云安装追加检查保护版本 0 重试、当前资源复用和 v1→v3 多实例迁移。

Node 同进程计数路径对照（每档 12 次插入，输出计数逐次等价）：2 万字符中位 7.39 → 0.96 ms；约 26 万字符中位 99.57 → 12.46 ms，缓存路径最大 15.37 ms。它是计数计算时间，不能作为浏览器首帧或原生输入法延迟。复现数据在 test-results/goal-hardening-count-benchmark.json。

| 检查 | 本轮实际结果 |
|---|---|
| typecheck、lint | 最后产品及测试修改后均退出 0，无类型或 lint 错误 |
| pnpm run test | 1598 项单元、3 项工程检查器、10 项 Python 编排回归全部通过；双入口注册审计通过，网络请求 0 |
| governance、catalog、knowledge | 治理退出 0；30 个插件、196 条能力声明一致；47 份文档、276 份 ADR、1 个已审技能通过，保留静态检查范围限制 |
| test:e2e | Chromium 448/448，4 workers，零重试、零跳过；共享页面关闭 guard 收口后另跑 2/2 输入恢复与关闭保护，原阈值不变 |
| test:performance-browser | 原 2000 节点、1600 连线、2000 万字符场景 1/1，通过现有预算 |
| build | 托管生产构建退出 0；包含共用云正文读取模块及数据 Worker 10 打包 |
| build:portable | 退出 0，源码重建 HTML、规则及校验清单；HTML 3,704,659 字节 |
| test:portable | 新成品的真实 file:// 239/239，4 workers，零重试、零跳过；使用 synthetic-45.e8 合成书覆盖额外交付书场景 |

浏览器压力单次记录：打开 2197 ms，小地图 245 ms，全选 141 ms，打开编辑器 207 ms，输入断言 198 ms。它是原预算验收而非同机多轮输入帧对照；D08 连续输入端到端优化仍不能据此关闭。完整指标为 test-results/performance 下 performance-metrics.json。各阶段日志使用 test-results/goal-hardening-* 前缀，首轮失败、旧颜色实现负例和最终通过均保留。

独立读回 SHA-256：HTML `7472c882bda2a95fb4e23b1f30b34934f7436c762dfa4f4ced614c11da76c90f`，规则 `de6a2fcbafa11f7ef01cfe08996cb63d0d0c4d8479d761efb2d5eb69159e927a`，均与 artifacts/SHA256SUMS.txt 一致。保留单 HTML 体积提示和 Vinext 路由静态分类提示。仅关闭已核实的本轮 3061 服务及其子进程，没有结束其他开发进程。

公开变化：新增 document.replaceGuard@1，FileSaveTarget 兼容增加 isSameEntry，内容请求 SDK 按键推导类型；正文和 .e8 格式仍为原版本。控制库 v3 和用户数据 Worker 10 已准备兼容和故障测试，未执行线上迁移、升级、提交、推送或部署。未来上线须按 ADR-0276 停止旧控制面安装/升级写入；外部资源结果未知仍需对账。整套 UI/供应商替换、其余旧能力类型化及病理 Unicode 容量仍未完成，十项目标不登记为全部达标。未提交输入仅在插件激活实例内保留，页面关闭提示不等于进程崩溃恢复。


## RELEASE-20261215

2026-12-15，按负责人“发布和提交”要求验证当前工作树，范围见[发布决定](decisions.md#release-20261215)。Windows 本机 Node 24.21.0、pnpm 11.19.0，沿用已安装的 Chromium。仅在命令环境匹配原有 pnpm 存储布局并禁止自动安装；冻结安装使用离线缓存。Python 使用宿主实际运行时，系统 python.exe 商店别名无法启动，不计为检查通过。

| 检查 | 最终结果 |
|---|---|
| governance.py check、echo8-catalog.mjs | 退出 0；30 个 manifest、195 条能力声明一致，保留静态检查范围限制 |
| pnpm install --frozen-lockfile --offline | 退出 0；锁文件和依赖声明未变 |
| pnpm audit --prod | 退出 0；未发现已知生产依赖漏洞 |
| typecheck、lint | 退出 0；锁测试夹具修订后再次通过 |
| 锁取消定向复验 | 正常宿主与 --no-experimental-global-navigator 各 5/5；修订前后失败与通过分别保留 |
| pnpm run test | 最终复跑 1,575 项单元和 3 项工程检查器测试通过，双入口注册审计通过，零网络请求 |
| pnpm run test:e2e | Chromium 446/446，通过；4 workers，零重试、零跳过，禁止更新快照 |
| pnpm run test:performance-browser | 1/1，通过原 2,000 节点、1,600 连线与 2,000 万字符场景 |
| pnpm run build | 托管生产构建退出 0 |
| pnpm run build:portable | 退出 0；重新生成 HTML、规则与 SHA256 清单，HTML 3,689,842 字节 |
| pnpm run test:portable | 真实 file:// 237/237，通过；4 workers，零重试、零跳过；额外交付书用例使用既有 synthetic-45.e8 合成书 |

HTML SHA-256 为 `84457971f9687fd5d09508f557e5cbf31efa7de3f08b446eb84c019b82ae8a9a`，规则 SHA-256 为 `de6a2fcbafa11f7ef01cfe08996cb63d0d0c4d8479d761efb2d5eb69159e927a`，均已独立读回核验。保留既有单文件体积和 Vinext 路由静态分类提示。

上一版 GitHub run 49249775936 的单元失败已定位为 Node 22 缺少 Web Locks 时，迟到原生锁测试误用了同步进程锁。通过关闭 navigator 在本机复现原断言失败，再仅修订测试夹具；保留拒绝和释放断言，并新增持锁数量检查。产品 src、app、cloud 与浏览器验收启动时的逐文件摘要一致。托管全部用例完成后，Windows 测试服务收尾未退出；核实 PID 与专用 3057 端口后仅结束本轮 vinext 服务，其 workerd 随之退出，测试正常报告 446 passed、退出 0。性能回归改用显式管理的隔离服务，结束后关闭，无产品或门禁改动。

原线上 Worker 版本为 `9008dee8-26fb-41a9-9597-a88786437cba`。已记录 D1 Time Travel 当前恢复书签，完整数据库导出被自动审批拒绝且未执行；采用 Cloudflare 原生备份记录，不进行数据迁移或恢复。GitHub main 远端预检与本地基线一致，推送凭据已用 dry-run 核验。

产品与规范已提交为 `ae42fbe6257eec3d609ab2a09d5b615670f1f99e`。使用已通过门禁的 dist 构建执行 `pnpm exec vinext-cloudflare deploy --skip-build --config dist/server/wrangler.json`，退出 0，现有主站 [echo8.ytenglee90.workers.dev](https://echo8.ytenglee90.workers.dev) 的新 Worker 版本为 `ae000c1e-f1fc-49de-bc0a-e610e1dcdf7b`。既有 CONTROL_DB、ASSETS、Origin 绑定保留；没有执行数据库、个人数据 Worker 升级或秘密更新。

2026-12-15T14:32:28Z，独立全新 Chromium 上下文对正式网址完成线上冒烟：HTTP 200、书库启动、新建本机节点、正文编辑、打开纯正文浮窗、窄窗编辑、系统关闭后原画布保留修改均通过。未捕获页面异常或本站 5xx，无模型请求；未登录个人账户或修改远端书籍。截图与脱敏 JSON 保存在本机日志目录。后续提交仅补充发布和交接记录，不改变已部署产品源码。

本机日志和恢复元数据位于忽略目录 `test-results/release-20261215/`。本次没有验证其他浏览器、真实个人书籍、原生系统输入法、付费模型或跨设备云端授权流程；不宣称这些范围通过。正式交付的浏览器范围沿用负责人已批准的 Chromium 限定，现有 CI 配置保持原样。

**BF-20261214 · 2026-12-15 · [接入基线已批准](decisions.md#bf-20261214-v14)**。工作目录为 `Canvas-App/infinite-canvas/`，HEAD 见[基线](architecture-baseline.md)。Windows，Node v24.21.0，pnpm 11.19.0。Kit 需要 Python 3.10+，本机使用 Codex 随附的 Python 3.12.16，表中 python 指该解释器。项目验证命令、源目录及禁止依赖以[验证配置](verification.json)为准。未授权自动安装、依赖修复或环境持久变更。

## ENGINEERING-SKILL-V1

2026-12-15，负责人明确授权创建基于 V1.4 的新工程技能并替换旧技能。范围与决定见 [ADR-0275](../ADR-0275-V14-ENGINEERING-SKILL.md)和[授权记录](decisions.md#engineering-skill-v1)。本次不修改产品源码、公开协议、格式或部署配置。

修改前归档本次涉及文件及当时工作树中的未提交/未跟踪文件，共 154 个条目，逐项读回校验 SHA-256。本机恢复点为 `local-data/maintenance/engineering-skill-replacement-20261215-155532/before.zip` 及同目录 manifest.json；其中包含旧项目技能的 43 个文件和旧用户入口的 2 个文件。删除前重新核对文件集合与摘要，保护旧技能里已有的未提交修改。归档为忽略的恢复材料，不是活动规则来源。

最终结果：项目旧技能的 43 个文件与用户级旧入口的 2 个文件已删除，新工程技能和用户级发现入口已安装并核对摘要。活动入口、源码工具和包命令中已无旧技能引用；旧名称仅保留在显式退役记录及本机恢复归档中。新项目技能已手动用于本次代码审查，宿主新会话发现仍未验证。

| 检查 | 实际结果 |
|---|---|
| 工程技能与项目知识 | 47 份文档、275 份 ADR 和 1 个已审项目技能通过；3 项检查器负例测试通过 |
| 治理与目录 | 普通治理检查通过；30 个插件、195 条能力声明、接入路径及命令顺序比对通过；T0 编排回归 10/10 |
| typecheck / lint | 均退出 0 |
| test | 1,575 项业务单元测试通过，注册审计通过，审计网络请求 0 |
| test:e2e | 2 个 worker、独立端口 61584，446/446 通过，原命令退出 0 |
| build:portable | 退出 0，重建 HTML、规则与校验表；HTML 3,689,842 字节 |
| test:portable | 2 个 worker，236 项通过，1 项按条件跳过，退出 0。跳过项需要 ECHO8_ACCEPTANCE_BOOK，本次未提供外部交付书 |

从浏览器验收开始到便携测试结束，src、app、cloud 的逐文件摘要保持一致。产物覆盖前另存 before-build.zip。未修改业务源码、依赖、锁文件或断言；测试范围为本地 Chromium，无生产部署。

原生 `pnpm run test:engineering` 首次触发 pnpm 11 的依赖自动安装检查并在无 TTY 下中止，没有执行测试或完成安装。之后沿用项目检查器的临时环境：保持实际全局虚拟仓库布局、依赖不一致时报错、禁止 Corepack 联网；原脚本通过，未修改依赖或锁文件。

托管用例全部完成后，开发服务器已关闭监听但 Node 进程未退出；核对本轮 PID、启动时间和全部 446 项完成记录后停止该进程，原测试命令正常退出 0。外层日志包装器随后因 GBK 输出错误中止；确认原命令结果后，在临时子进程设置 UTF-8 并继续构建和便携回归。未改项目启动或测试配置。

系统 `skill-creator` 的 quick_validate.py 尝试执行时缺少 PyYAML，未成功运行；没有为此安装依赖。新技能的 YAML、名称、描述、UI 调用和本地引用已通过项目的 Node/YAML 检查器。当前会话启动时已暴露旧技能元数据，磁盘替换不能撤回已加载上下文；新会话的自动发现和触发仍待验证。

## T3-callers

2026-12-15 · [追加范围](decisions.md#t3-callers)涉及 7 个源文件和[工作区动作测试](../../tests/workspace-actions.test.ts)。以下结果基于 54755c0 的现有工作树，包含之前的试点及编辑器改动。

- 用项目的 TypeScript 编译器核对 [13 处直接请求](contracts.md#t3)的共享类型来源、请求表达式和异步结果。内存中将 nodeId 拼成 nodeID，13 处均报 TS2561。将每个 `length` 的原表达式转为字符串，改动前 1 处报 TS2322，改动后 13 处均报错。最初用常量替换还触发了未使用变量诊断，改为 String(原表达式) 后只产生预期的类型错误。6 个文件去掉类型和注释后的 JavaScript 一致。
- 工作区读取、比较和摘录预览的 JavaScript 有变化。使用模拟正文服务对比改动前后 504、168、504 组参数的校验、调用和结果，共 1,176 组一致。在内存模式下使用应用内核运行的 3 项回归在改动前后均通过，包括 UTF-16 切片、字符串参数、长度上限和过期修订。编辑器 4 种长度的初读、改写、撤销及缺失节点复核通过。
- 就绪检查、目录核对、类型检查和 lint 通过。定向测试 179 项及内核 9 项通过，含 2,000 万字符正文、热停用、TXT 和 DOCX 导出。首次 `pnpm run test` 的 11 项导航、1,575 项 Node 测试和双入口注册检查通过。
- 托管回归期间，[ADR-0275](../ADR-0275-V14-ENGINEERING-SKILL.md) 更新了工程入口。工作树检查发现这一变化后暂停构建。确认产品源码、依赖、浏览器用例和构建命令一致后，按新入口重新通过就绪、目录、类型和 lint 检查。再次运行 `pnpm run test`，通过 3 项工程检查器测试、1,575 项 Node 测试和双入口注册核对。
- 按顺序执行 `pnpm run test:e2e`（446/446）、`pnpm run build:portable` 和 `pnpm run test:portable`（237/237）。HTML 共 3,689,842 字节，SHA-256 前 16 位 84457971f9687fd5。两份规则资源不变，已复核校验表。保留 Vite 的 500 kB 分块警告。两套均使用本地 Chromium、4 个 worker，禁止更新快照。与上轮用例 ID 和标题一致，无跳过或重试。便携版使用 45 卡合成书，未使用真实书籍、测试其他浏览器或部署。

本机忽略目录 `test-results/t3-unify-20261215/` 留存编译对照、模拟测试、回归日志与报告。摘要 evidence.json 的 SHA-256 为 cf998f6a41fd1ae87371d45d20865b453b0c390a49a5c9c666ab641c076e2e59。

## T3

2026-12-15 · [G4 单点试用](decisions.md#t3)。核对同一 HEAD 54755c0 上两份工作树。首次 T3 只变动 [ContentReadRequest、ContentReadResult](../../src/protocols/content.ts)、[提供者](../../src/plugins/text-node/capability-runtime.ts)、[编辑器](../../src/plugins/editor/editor-runtime.ts) 与[内核回归](../../tests/kernel-contract.test.ts)共 4 个文件。恢复验收时工作树另有 37 个文件差异，包含 [ADR-0274](../ADR-0274-DETACHED-EDITOR-WINDOW.md) 所述浮窗变更。这 4 个 T3 文件的摘要保持一致。保留两个阶段的本机归档，未回退其他改动。

### 契约与兼容

- 按 TypeScript 调用表达式核对 [13 处直接请求](contracts.md#t3)。在内存中分别拼错 totalLength 和 nodeId，将 revision 和 length 改为字符串。接入前提供者和调用处均未报错，接入后四种错误分别被 TS2322 或 TS2561 拦截。正常源码通过类型检查。使用项目编译选项去掉注释比较三份产品文件，前后 JavaScript 字节相同。
- [B21](behavior-baseline.md#b21) 在接入共享声明前后均通过。另在独立 Node 进程内临时导出实际 readWholeDocument，使用内存内核、文本节点插件与编辑器视图客户端，对照同一批长度 0、5、65,538、262,144 的正文。初读、改写、撤销均相符，缺失节点按预期拒绝。生产代码未增加导出。
- 首轮定向内核 11/11、架构边界与编辑器、纠错、工作区动作合计 86/86。首次全量 Node 1,570/1,570，命令注册核对通过。托管 438/439，退出 1，停止当轮构建。唯一失败在 [rule-import-cancel.spec.ts](../../e2e/rule-import-cancel.spec.ts) 原第 52 行，按 Escape 后 5 秒内设置中心仍在。原报告与追踪保留。

### 当前工作树验收

原失败场景单进程开启追踪重跑 5 次均通过。当前工作树先通过一次托管 446 项、构建和便携 237 项。另以受控 File.text 在读取规则文件时暂停。进入忙碌状态后，原用例按“选择新的纠错规则”查找的状态已为零，但导入面板仍在。此时 Escape 只取消导入，设置中心保留。放行读取并等待整个面板消失后，Escape 关闭设置中心。两条诊断路径均通过。原追踪中开始设置文件到发送 Escape 约 15 毫秒。试验证实了等待条件的缺口，未确定首轮失败的唯一原因。

[回归用例](../../e2e/rule-import-cancel.spec.ts)改为先确认选择界面已出现，再按原 15 秒上限等待整个导入面板退出。保留最终关闭断言，未改产品。在修改后的测试文件上用 2 个 worker、`--repeat-each=5 --trace=on` 复测 3 项，15/15 通过。下表记录最终验收。

| 项目 | 结果 |
|---|---|
| 就绪检查、目录、类型和 lint | 各退出 0。使用 `python -B tools/governance.py check --ready`、`node --experimental-strip-types tools/echo8-catalog.mjs`、`pnpm run typecheck`、`pnpm run lint` |
| 定向与全量 | 11 项内核通过，编辑器夹具和编译输出重验一致。`pnpm run test` 中 11 项仓库导航测试、1,574 项 Node 测试和双入口注册核对通过 |
| `pnpm run test:e2e` | Chromium 托管 446/446，原失败用例在全量中通过 |
| `pnpm run build:portable` | 退出 0。HTML 为 3,689,744 字节，SHA-256 前 16 位 b2a9336c24e6ab48。与恢复验收时的 HTML、两份规则资源及校验表逐项一致。保留 Vite 的 500 kB 分块警告 |
| `pnpm run test:portable` | Chromium file:// 237/237，含上轮 45 卡合成书 |

两套 Chromium 全量测试均为 4 个 worker，使用隔离目录、离线资产与 `--update-snapshots=none`。对照收集清单，原用例 ID 和标题均保留，每套增加 7 项。无跳过或自动重试。目录和单测命令包含原有链接及导航一致性检查。未修改 CI、安装依赖、使用真实交付书或部署，未做其他浏览器兼容测试。

本机忽略目录 `test-results/t3-20261215/` 保留两次归档、编译实验、编辑器夹具、报告和追踪。摘要 evidence.json 的 SHA-256 为 1441a7a04a9ae936025d01a45385d2ab60e4396494c76c8f9bc772172511f146。目录可能被清理，复核以保留的测试代码和本节范围为准。

## T2-ACD

2026-12-15，按[本次范围](decisions.md#t2-acd)仅使用 Chromium 153.0.8010.12。Windows 11 22631，i7-14700K，28 个逻辑处理器，约 32 GiB 内存。与[接入基线](#基线就绪检查)的 1,127 份文件摘要一致。浏览器用已安装依赖、离线语言资产和合成数据，每轮新建本地 vinext 开发服务、独立端口及输出目录，结束后关闭。原有超时和断言保持不变，无自动重试或快照更新。

前置 `python -B tools/governance.py check --ready`、`node --experimental-strip-types tools/echo8-catalog.mjs`、`pnpm run typecheck`、`pnpm run lint` 各退出 0。仓库画布技能涉及的操作限前置参考阅读与目录命令内置的 checkLinks。后续按项目源码、原测试和实测数据独立取证。T2-A 暴露的失败保留，T2-C、T2-D 为独立诊断，未继续构建或发布。未执行全量交付流程或重建便携成品。

本机忽略目录 `test-results/t2-acd-20261215/` 保留 67 份既有改动的归档 `orig.zip`、测试日志、临时探针和追踪。`evidence.json` 包含用例 ID、测量值和 131 份文件的摘要，SHA-256 为 `220dbd543b3d765320e5f5a2922ff046b3b506e1a5a2654502a7e944cadf94fa`。本机目录可能随测试清理。

### T2-A

对照原始报告，27 项中 17 项等待书库超时、9 项耗尽整例时限、1 项合成工作流仍在运行。原集合只跨 8 个文件。[配置](../../playwright.config.ts)按文件并行，为达到 14 个并发进程，从 account-persistence-preferences、connection-junctions、editor-formatting、empty-canvas、group-connections、minimap、persistence-checkpoint、workspace-actions 各加入首个用例。用同一份 35 项 ID 清单逐轮复制为选择文件。执行 `pnpm run test:e2e --workers=N --last-failed --last-failed-file <副本> --update-snapshots=none --add-reporter=json --output <分轮目录>`。并发峰值根据用例起止时间核对。每份报告均无跳过、无重试。P95 取排序后第 34 个用例的耗时。

| 进程峰值 | 开始前的服务状态 | 通过 | 原 27 项通过 | 总秒数 | P95 秒 | 最低系统可用 GiB | 退出码 |
|---|---|---|---|---|---|---|---|
| 2 | 新服务 | 35 | 27 | 55.86 | 6.75 | 13.79 | 0 |
| 6 | 新服务 | 35 | 27 | 39.91 | 10.23 | 11.45 | 0 |
| 14 | 新服务 | 34 | 26 | 44.64 | 19.93 | 8.12 | 1 |
| 14 | 预先打开一次书库 | 34 | 26 | 42.62 | 16.48 | 8.17 | 1 |
| 14 | 新服务 | 34 | 26 | 44.04 | 19.08 | 8.57 | 1 |
| 14 | 预先打开一次书库 | 34 | 26 | 42.40 | 16.55 | 8.53 | 1 |

各轮均先请求服务根路径确认可用。预热另用独立浏览器打开书库再退出。首次预热脚本未找到直接依赖 playwright，退出 1，尚未跑用例。改用仓库已安装的 @playwright/test 后完成两轮。未安装依赖。

4 轮 14 并发均在 [critical-workflows.spec.ts](../../e2e/critical-workflows.spec.ts) 第 504 行用例进入第 10 行时，等待书库可见超过 5 秒，尚未检查首页按钮。另用 `observe.mjs` 同时导航独立浏览器，记录原 5 秒窗口内的结果后继续观察。2 个页面均在导航完成后约 1.83 秒观测到书库。14 个页面均超出窗口，最终在约 5.10–5.15 秒观测到书库，未记录页面异常、失败请求或 HTTP 错误。时间包含自动化轮询。结果支持高并发下书库就绪延后。未定位唯一瓶颈，也无法覆盖原 27 项的全部原因。保留默认配置，后续分段测量脚本请求、执行与首次渲染。

### T2-C

[正式性能测试](../../browser-performance/extreme-canvas.spec.ts)用 `pnpm run test:performance-browser --workers=1 --repeat-each=3 --update-snapshots=none`，退出 0，3/3 通过。三次共享本轮开发服务，浏览器上下文独立。每次 2,000 个节点、1,600 条连线、一个 2,000 万 UTF-16 单元的正文，使用有换行的合成内容。[原预算](../PERFORMANCE-BUDGETS.md)保持不变。

| 毫秒 | 第一次 | 第二次 | 第三次 | 上限 |
|---|---|---|---|---|
| 开书至命令可用 | 8,186 | 6,125 | 5,905 | 15,000 |
| 小地图 | 451 | 481 | 443 | 5,000 |
| 全选 | 418 | 461 | 377 | 5,000 |
| 编辑器打开 | 513 | 531 | 489 | 5,000 |
| 首次输入至断言通过 | 1,194 | 1,174 | 1,107 | 5,000 |

从[内核契约](../../tests/kernel-contract.test.ts)提取原夹具及长文和搜索两例，仅加计时输出，分别在 3 个新 Node 进程运行，6/6 通过。306 块。创建 24.2–27.8 毫秒、中部编辑 1.61–1.71 毫秒、保存 317–408 毫秒、解析 196–199 毫秒。正向补丁 84,676 字节。2,000 节点搜索用例含建图和检索共 4.29–4.33 秒，字面查询约 14 毫秒。

独立观测副本沿用原交互，普通视口挂载 20 张卡，全选后 16 张。保持小地图打开，逐次插入 24 个中文字符并核对正文。含自动化和追踪开销的插入至断言 P95 为 1,459 毫秒。另关闭诊断追踪，用相同画布各插入 12 个中文字符，直接在页面内从 beforeinput 计到动画帧回调。该值反映调度延迟，无法直接代表屏幕实际显示时刻或原生输入法表现。

| 正文长度 | 首帧中位毫秒 | 首帧 P95 毫秒 | 第二帧中位毫秒 | 输入前后强制回收后 JS 堆 MiB |
|---|---|---|---|---|
| 2 万 | 68.3 | 188.1 | 170.5 | 56.0 → 59.7 |
| 2,000 万 | 187.2 | 226.7 | 362.6 | 76.6 → 98.5 |

另在长文中插入 36 个字符，编辑区 DOM 的 textContent 由 262,016 增至 262,052 个 UTF-16 单元。每 12 次回收后的 JS 堆依次约 95、104、104 MiB，最终校验后约 94 MiB。短时采样无法判定长期泄漏。对 Chromium 主线程 9,993 个 CPU 样本按栈中最近的 src 文件归类，[字符统计](../../src/services/text-metrics.ts)占 40.5%，[插件上下文](../../src/core/plugin-manager.ts)占 16.2%，[选区恢复](../../src/plugins/editor/dom-text-selection.ts)占 9.0%。可见 [countContentChunks](../../src/plugins/text-node/operations.ts)、[摘要读取](../../src/plugins/text-node/plugin.ts)与受控输入选区恢复调用链。样本包括后台统计和回收。后续应分别验证每条路径对延迟的影响，保持修订、可读字数与选区语义。

### T2-D

Node 使用 `node --experimental-strip-types --test --test-concurrency=1`，各组均退出 0。分项计数包含重复执行。

- 10 份服务与插件测试 37/37，覆盖注册冲突、惰性加载、[持久化屏障](../../tests/persistence-barrier-checkpoint.test.ts)、历史压缩、工作区恢复、混合移动与连线。内核筛选 37/37，含热停用、历史、迁移、长文、搜索和 B15–B19。[合成工作流](../../tests/ai-collaboration.test.ts) 2/2，验证停用后不重发和持久化拒绝后的回滚。
- 用同一内核夹具另做 2 项压力试验，2/2 通过。文本插件 50 次暂停与 50 次停用交替，每轮关闭后资源为零，旧历史可撤销重做，重启两次仍只有一份 UI 贡献，资源恢复为 83 项。每 10 轮序列化、解析并在新内核逐条校验，10 次一致。另模拟提供者注册后启动失败 50 次，清理后重新启动，每轮调用仅响应一次。
- 独立重复 10 轮，每轮 11 项，110/110 通过。包括上述工作流两例、在途请求停用、[旧书及写入失败 B15–B19](behavior-baseline.md)、任务占满时的日志确认、失败重试与快照期间的日志隔离。
- Chromium 以 2 个进程运行 [恢复管理](../../e2e/recovery-management.spec.ts)、[安全启动](../../e2e/startup-recovery.spec.ts)与[检查点](../../e2e/persistence-checkpoint.spec.ts)三份测试，5/5 通过。未读取真实交付书、调用付费模型、演练生产备份恢复或发布。

## 基线就绪检查

2026-12-15，按[正式接入决定](decisions.md#bf-20261214-v14)复核。HEAD 与 [T2-F1](#t2-f1) 一致。核对该轮 7 份浏览器报告和[合成书补验](#合成书补验)的便携全量报告，8 份摘要均相符。源码、测试、工具及 4 份输出与受测版本一致。托管 439/439、便携 230/230 均为此前本地 Chromium 的结果，后者使用合成书。

复核范围包含未提交改动。按 Git 索引和未忽略的未跟踪文件，取 `src/`、`app/`、`tests/`、`e2e/`、`portable-e2e/`、`scripts/`、`tools/`、`artifacts/`、`.github/workflows/` 下的普通文件，另含 `package.json`、`pnpm-lock.yaml`、`public/Echo-8-text-assist-rules.txt` 与项目目录的 [module-catalog.json](module-catalog.json)、[capability-catalog.json](capability-catalog.json)、[verification.json](verification.json)。按仓库相对路径的 Unicode 码点升序排列，每行写入文件原始字节的 SHA-256 小写十六进制值、两个空格、以斜杠分隔的路径和 LF。共 1,127 个文件，合并文本的 UTF-8 字节 SHA-256 为 `2bba6c0034e8e307eaa6968dc6e307498deeb3858ab42ed6d3c40c96f6c93d56`。

登记前归档 67 份未提交文件并读回校验。本机忽略目录 `test-results/v14-adopt-20261215/` 中的 `before.zip`（SHA-256 前 16 位 788e30de046538fe）和 `before.json` 用于本次差异复核，可能被后续测试清理。

| 本轮命令 | 退出码 | 核对结果 |
|---|---|---|
| `python -B tools/governance.py check` | 0 | 普通检查通过。启发式扫描 654 个 JS/TS 文件，匹配 3,213 处相对导入 |
| `python -B tools/governance.py check --ready` | 0 | 档案与接入记录均为 approved，指令审查为 reviewed，4 项冲突已解决 |
| `node --experimental-strip-types tools/echo8-catalog.mjs` | 0 | 30 个插件清单、195 条能力声明（含核心）一致。核对 41 份文档的本地链接、接入证据路径和脚本名 |
| `python -B -m unittest tools.test_verification -v` | 0 | 10/10 通过，覆盖命令顺序、前置拒绝、启动失败、失败即停和成品保护 |
| `git diff --check` | 0 | 仅提示部分已有文件在 Git 下次处理时将转换行尾 |

另以 `unittest.mock` 在内存中逐次替换检查器读取的单一字段。档案为 draft、接入为 draft、接入授权引用为空、指令审查为 blocked 时，`check(ready=True)` 均返回对应错误。还原读取方式后通过。未改磁盘审批数据。对照接入前的 1,706 份文件，差异仅在 [INDEX](../INDEX.md) 和 13 份项目记录。另核对这 14 份文件中的 360 处本地引用（含 73 个章节定位），均可解析。

本轮只核对接入就绪状态、目录和工具回归。未执行会重新构建成品的组合命令 `verify`，未重跑浏览器、远端 CI 或部署。检查器只验证结构和已配置的规则，不能认证授权、运行时行为或发布就绪。

## 合成书补验

**2026-12-15 · 本地 Chromium 153.0.8010.12。** 上轮 [T2-F1](#t2-f1) 的 229 通过、1 条件跳过保持原记录。本次使用合成输入单独补验，未提供外部交付书。核对上轮 7 份浏览器报告摘要及验收清单，源码、测试、依赖清单及 4 份成品与上次验证时一致，差异仅为后补的 9 份项目记录。沿用上轮 HTML（SHA-256 前 16 位 d8aad33691ec9523）、离线环境及原超时。未重建成品或重跑托管全量。

1. 用 [workflowHarness](../../tests/helpers/workflow-harness.ts) 的内存内核及固定响应提供者创建 5 条相互独立、各含 9 个串行任务的链，并行上限 4。调用 `ai.collaboration.start@1`，等待 45 项全部发布并各有唯一成果。用原生写入器生成 v2 书籍，经独立内核重开后卡片、成果 ID 和修订相同。生成时 45 次本地模拟调用，重开时 0 次。
2. 仅给本轮便携测试进程设置 `ECHO8_ACCEPTANCE_BOOK` 指向该合成书。先在 `pnpm run test:portable` 后指定 [delivery-book-acceptance.spec.ts](../../portable-e2e/delivery-book-acceptance.spec.ts) 和 `--workers=1 --trace=on`。原用例 1/1 通过。追踪只含 file 与 blob 请求。在下述副本检查通过后，再执行全量 `pnpm run test:portable --workers=2 --update-snapshots=none`，两次输出分目录并附加 JSON 报告。全量 230/230 通过，零跳过、零重试，两次退出 0。与上轮全部用例 ID 及标题一致。
3. 另用两个离线浏览器上下文经书库打开、等待[命令可用](../../e2e/helpers/canvas-ready.ts)、检查 45 张卡片均为已完成，再从命令面板[另存本地副本](../../e2e/helpers/workflow-artifacts.ts)。第二次打开第一份副本。原件与两份副本经[解析器](../../src/plugins/import-export/codec.ts)读回，8 个文档命名空间逐项一致，含 45 份正文和 125 条连接。未发现页面异常或外部请求。文档修订依次为 681、682、683，保存时间有变化。内存夹具的 7 个插件描述在便携另存后变为 31 个，原 7 个标识均保留。文件摘要不同，未要求逐字节相同。

本机忽略目录 `test-results/t2-synthetic-20261215/` 留存合成书、额外探针脚本、报告及脱敏摘要 `evidence.json`（SHA-256 前 16 位 ed8596126e6b8589）。该目录可能清理。普通治理检查、目录检查通过。此次补验覆盖状态恢复、数据往返和离线边界，不能证明用户的实际交付书可用、外部服务兼容或生产恢复就绪。

## T2-F1

**2026-12-14 · [专项授权](decisions.md#t2-f1) · 编辑器首字偏移已修复，Chromium 合成数据回归通过。** [首次 T2](#t2) 的失败证据继续保留。沿用原工作树、离线环境、浏览器版本、2 个 worker、零自动重试、原断言和超时。验证对象为 54755c0 及本地未提交工作。用例清单按 ID、名称对照，原托管 438 项和便携 229 项全部保留，两端各增同一项 [B20 回归](../../e2e/helpers/markdown-editor-scenario.ts)。

| 检查 | 本轮实测 |
|---|---|
| 修复前最小场景 | 暂停浏览器时钟推进，在点击与下一帧之间用键盘输入首字。原实现得到 `快速输入保*持稳定*`，原断言预算 5 秒内未恢复，退出 1 |
| 修复后定向浏览器诊断 | 编辑器初验 10/10。最终版帧内用例重复 3/3，覆盖组合期间的点击、双次切换及单步撤销重做。原[节点链接用例](../../e2e/critical-workflows.spec.ts)第 2767 行重复 10/10。三轮均退出 0，独立于托管全量 |
| 普通治理检查、目录、类型和 lint | 各退出 0。目录核对 30 个插件、195 条能力声明。审批字段仍为草稿 |
| Node 定向测试 | 下方 V1.4 的边界等 35 项、内核契约 14 项，加 `node --experimental-strip-types --test tests/editor-markdown.test.ts tests/markdown-shortcuts.test.ts` 7 项。56/56 通过，覆盖无效请求、目标视图、过期清理、快捷键、停用重启和旧格式保存重开 |
| `pnpm run test` | 退出 0。技能导航 11/11、Node 1569/1569，零跳过或取消。注册审计通过，网络请求为 0 |
| 历史子集及 `pnpm run test:e2e` | 均退出 0。历史子集 27/27，全量 439/439，均无跳过。历史 27 项及原失败用例在全量中也逐项通过 |
| `pnpm run build:portable` | 托管全量成功后备份并核验 4 份文件。构建退出 0，生成 3,683,243 字节的 [Echo-8.html](../../artifacts/Echo-8.html)。Vite 提示压缩后的 JS 块超过 500 kB。未调整预算。两份规则内容未变，[校验表](../../artifacts/SHA256SUMS.txt)与实际 SHA-256 一致 |
| `pnpm run test:portable` | 退出 0。通过 file:// 验收 230 项中的 229 项，0 失败，1 项按原条件跳过。含 [离线启动](../../portable-e2e/portable-startup.spec.ts)、无意外外链、编辑和保存重开。未提供 `ECHO8_ACCEPTANCE_BOOK`，未运行[外部交付书场景](../../portable-e2e/delivery-book-acceptance.spec.ts) |

**对照。** 复用 [T2](#t2) 的 Playwright 参数、历史 ID 和本地服务隔离方式。原例用 `--repeat-each=10`，新增场景指定 `e2e/editor-formatting.spec.ts --grep "Markdown includes the first character" --repeat-each=3`。全量命令均按实际清单逐项核对。另在托管全量用例结束后，以原探针观察 3 个独立新页面。点击后 5.3–5.8 ms 已选中斜体占位文字，首字 beforeinput 出现在 27.3–28.3 ms，三次均得到 `快速输入*保持稳定*`。时间只描述本机顺序，不作为新阈值。核对各次服务归属后关闭，端口已释放。

**边界。** 见本机忽略目录 `test-results/t2-f1-20261214-721b/` 中的运行记录、追踪、备份和脱敏摘要 `t2-f1-evidence.json`（SHA-256 前 16 位 e270853d71fe7d09）。本轮仅覆盖本地 Chromium，未实测操作系统输入法、其他浏览器或高并发根因，未接触真实书籍、生产服务或部署。公开协议、书籍格式、依赖和 CI 均未改变。T3 暂缓。

## T2

**2026-12-14 · B3 浏览器验收未通过。** [批准范围](decisions.md#t2)内的本地 Chromium 托管全量退出 1。依[原顺序](../../.agents/workflows/verify-echo-8.md)停止构建和便携验收。未执行发布、跨浏览器、真实项目 `verify` 或 `check --ready`，T3 暂缓。

沿用上述环境和原工作树。Playwright 1.63.0、Chromium 153.0.8010.12，已具备 6 份本地语言资源。仅在子进程设置 `ECHO8_OFFLINE_TESTS=1`、`COREPACK_ENABLE_NETWORK=0`、`pnpm_config_verify_deps_before_run=error`、`pnpm_config_enable_global_virtual_store=false` 并关闭遥测。使用合成书籍、隔离上下文和独占的 localhost 3000 端口。保留原断言与超时，未更新快照。

| 实际顺序 | 本轮结果 |
|---|---|
| 普通治理检查、目录、`pnpm run typecheck` 与 `pnpm run lint` | 各退出 0。档案与接入仍为 draft |
| 下方 V1.4 的两组 Node 定向命令 | 边界等 35/35、内核契约 14/14，各退出 0 |
| `pnpm run test` | 退出 0。技能导航 11/11、Node 1568/1568，注册审计通过。托管活跃 29/30、便携 30/30，审计网络请求为 0 |
| Playwright 清单与历史失败子集 | 三次 `--list` 均退出 0。托管 64 文件 438 项、历史子集 8 文件 27 项、便携 47 文件 229 项。按原失败 ID 执行子集 27/27 通过，退出 0 |
| `pnpm run test:e2e` | 约 10 分 32 秒，438 项 ID 与清单相同，437 通过、1 失败、0 跳过、0 重试，退出 1。历史 27 项均通过，含刷新后书籍及偏好、取消拖动、恢复管理和模拟同步 |
| `build:portable` 与便携实跑 | 未构建，未在 file:// 执行任何一项。229 项仅收集。未提供 `ECHO8_ACCEPTANCE_BOOK`，真实书籍验收仍未覆盖 |
| 失败诊断，单独计数 | 原[编辑器用例](../../e2e/critical-workflows.spec.ts)第 2767 行重复 10 次，2 通过、8 次同一断言失败，0 跳过、0 重试，退出 1 |

**复现参数。** 运行 `pnpm run test:e2e` 时附加 `--workers=2 --update-snapshots=none --output <独立目录> --add-reporter=json`，各轮指定独立的 `PLAYWRIGHT_JSON_OUTPUT_FILE`。子集另加 `--trace=on --last-failed --last-failed-file <原失败清单副本>`，来源为本机 kit-v11-20261214-4wh2fk 下的 hosted/.last-run.json。全量按默认配置保留失败追踪。单例诊断另加 `e2e/critical-workflows.spec.ts:2767 --repeat-each=10 --trace=on`。三轮均在结果全部写出、启动器仍等待服务退出时，核对进程父链、日志 PID 与监听端口后关闭本轮服务。已确认端口释放。

**历史 27 项。** 对照原 14 个 worker 的失败追踪与本轮 2 个 worker 的同一批用例。以下时间仅描述本机观测。

- 17 个书库断言原先都超过 5 秒预算。原导航耗时中位数 3141 ms，16 例结束时仍有源码请求未完成且未见 Worker 脚本请求。子集 17 例均在导航开始后 460–522 ms 发出 Worker 脚本请求并获 HTTP 200，书库断言用时 868–922 ms。请求时间不能代表 Worker 就绪。两批记录均未见页面异常或控制台错误。并发、缓存和运行顺序仍可能影响启动，未证实高并发失败的唯一原因。
- 原 9 个超时用例本轮子集各耗时 2861–7027 ms。工作流夹具从设置路由至失败收尾约 15818 ms，未进入页面导航。本轮准备与读取约 1902 ms，随后导航 58 ms，该例共 9932 ms。

**新增失败 B20。** 第 2827 行点击斜体，紧接着输入“保持稳定”。第 2830 行预期末尾为 `快速输入*保持稳定*`，实际为 `快速输入保*持稳定*`，等待 5 秒仍未改变。前面的节点链接、原生输入回退、加粗及无编辑器报错断言均通过。

另在同一诊断服务用 [合成书籍](../../e2e/helpers/text-node-fixture.ts) 打开新文本节点，仅输入“快速输入”、点击斜体、立即逐字输入“保持稳定”。在 3 个独立页面用点击、beforeinput 和 DOM 变更记录顺序，均复现。以点击为零点，首字在 3.1–3.2 ms 写入，下一帧回调在 18.8–18.9 ms，斜体占位文本在 24.0–24.6 ms 才被选中。探针属于诊断，不计入套件。未验证错误格式是否落盘，也未测真实输入法或发生率。

[工具栏](../../src/plugins/editor/EditorFormatBar.tsx)发出 `editor.markdown@1` 后，[编辑器](../../src/plugins/editor/model.ts)校验目标并发出临时意图。[路由](../../src/core/message-router.ts)按帧分发，[写作区](../../src/plugins/editor/EditorWritingArea.tsx)收到时才按当前选区计算编辑。首字先进入正文，后续字符替换占位文字。该顺序足以解释本次偏移。此为修复前的调用链，后续见 [T2-F1](#t2-f1)。

**证据与恢复。** 本机忽略目录 `test-results/t2-20261214-46ce25i/` 保留各轮日志、JSON、trace 及脱敏摘要 `t2-evidence.json`（SHA-256 前 16 位 462600538b11e2af）。其中包含全部 27 项对照、时间线与原报告摘要。该目录可能随测试清理。执行前备份 59 份已有变更，复核记录写入前 1706 份文件摘要全部一致。规则文件、HTML 与校验表共 4 份均未改变，无需回写。没有修改产品、测试、依赖、CI、协议或文件格式。

## V1.4 升级复核 · 2026-12-14

工作目录、HEAD、Node 与 Python 同上。以下为本轮独立执行的检查，使用已装依赖和离线夹具。未调用发布流程。

| 命令或检查 | 结果与范围 |
|---|---|
| `python -B tools/governance.py check` | 退出 0。扫描 654 个 JS/TS 文件、3211 处相对导入匹配。项目档案与 Brownfield 接入仍为 draft。检查器不会认证批准、自动触发或 V1.4 参考资料质量 |
| `node --experimental-strip-types tools/echo8-catalog.mjs` | 退出 0。30 个插件、195 条能力声明、41 份文档的本地引用、接入证据路径与应用脚本名一致 |
| `python -B -m unittest tools.test_verification -v` | 退出 0，10/10 通过。验证项目 T0 的失败停止、禁止隐式安装、命令次序和模拟成品保护 |
| `python -B -m unittest discover -s tests` | 在项目临时目录复制 V1.4 发行包，仅给临时副本换用项目检查器。退出 0，22/22 通过。包括非法导入、重复安装和审批负例。所有测试档案都与实际项目隔离 |
| `node --experimental-strip-types --test --test-concurrency=2` | 退出 0，35/35 通过。依次指定 tests 下的 architecture-boundary、audit-boundaries、junction-movement、workspace-persistence、persistence-barrier-checkpoint，各加 .test.ts。覆盖依赖、事务回退、停用、撤销和日志确认 |
| 内核契约定向测试，命令见下方 | 退出 0，14/14 通过，含 T1 的 5 项合成旧书场景。两轮 Node 均无取消或跳过，定向结果仅代表所选用例 |
| V1.4 资料与入口交叉核对 | 8 份 JSON 无重复键，29 项指令来源、4 项已解决冲突。复核当前 51 个技能入口摘要，另保留 27 个历史路径。三级入口、知识索引、项目文档和参考资料的 285 处本地引用与所用标题锚点可达。十项目标均映射到宪法和需求，7 个上游的 20 条 URL 记录与本地索引一致，未验证网络可达性 |
| `git diff --check` | 退出 0。Git 提示部分文件将按现有配置转为 CRLF，未改行尾配置。未跟踪文件另做字节和内容核对 |

```powershell
node --experimental-strip-types --test --test-name-pattern="^(native v1|text plugin hot-stop|plugin hot-stop|content catalog|selection deletes nodes|palette theme activation|interaction sessions|registered actions execute|TXT and DOCX export)" tests/kernel-contract.test.ts
```

**C2 内存实验。** 使用 `node --experimental-strip-types --input-type=module -` 临时输入脚本，启动仅含 textNodePlugin 的 memory-only 内核。通过 node.create 建立正文 A、一个 U+1F600、B 及 262144 个 x，合计 262148 个 UTF-16 单元，修订为 1。直接请求 content.read@1，默认返回 65536 个单元，请求 300000 返回 262144，起点 1 长度 2 返回完整表情，缺失节点拒绝。起点 −1 长度 1 时回传 −1 和 A，起点 300000 长度 1 时回传 300000 和空串。退出 0。见 [C2 调用方](contracts.md)，仅是现状观察，未引入永久用例或新契约。

**工作区保护。** 写入前将 58 项原文件归档到本机忽略目录 `test-results/kit-v14-mnvdchyt/pre-merge.zip`，逐项读回核对。162 项升级前摘要涵盖分发包、项目知识、技能、验证配置、已有修改、CI、包清单及便携成品等。对比后新增 3 份知识文件、修改 16 份导航或项目文档与记录（含工作区入口），其余 146 项摘要一致。临时归档可能被清理，不含个人书籍、账户或生产数据，不能用于产品数据恢复。无 Git 暂存或提交。

**历史日志核查。** 以下来自本机 `test-results/kit-v11-20261214-4wh2fk/`，未在本轮启动浏览器。按用例路径和行号将 test-e2e-native.log 的 27 项失败与 hosted-retry.log 的 27 项通过逐一匹配。两个日志的 SHA-256 前 12 位分别为 388049a30ad8 和 c8e291948785。

- 17 项在 5000 ms 内未找到书库区域，其中 16 项指向 critical-workflows.spec.ts 第 10 行，另 1 项指向 startup-recovery.spec.ts 第 79 行。它们未到达各自的后续业务断言。
- 9 项首个报告为测试时限耗尽，含 8 项 30 秒、1 项 60 秒。另 1 项在 execution-overview-scenario.ts 第 12 行等待合成工作流完成，触发 workflow-harness.ts 第 26 行的 15 秒断言，当时状态仍为 running。
- hosted-full.log 与 portable-test.log 只能确认 4 个 worker 下分别收集 438 和 229 项，缺少最终汇总。两个 .last-run.json 均显示 passed 和空失败列表，仅含状态与失败 ID，无法确认测试集合、版本或数量。并发、运行顺序、缓存与服务状态均需在 [T2](transition-plan.md) 核实。

**本轮未执行。** 未运行项目 `check --ready`、`verify`，未重新执行六项应用交付门禁、浏览器或发布验证，未重建 HTML。T0 与 T1 的旧结果不计入本轮。未验证新会话自动加载或上游浮动链接，未安装、联网、接触真实资料或部署。

## T0、T1 复验 · 2026-12-14

负责人批准范围见[分项决策](decisions.md#t0)。在同一工作目录和上述运行时执行。以下结果更新前次接入时的指令审查和本机启动状态。原始失败保留在后文。

| 复验 | 结果 |
|---|---|
| `python -B -m unittest tools.test_verification -v` | 项目[回归](../../tools/test_verification.py) 10/10。修改前首批 8 项中 5 项失败，包含四类越过失败步骤的反例及启动命令不匹配。修正后新增环境与脚本替换反例，全部通过 |
| `python -B -m unittest discover -s tests` | 临时复制原始 Kit，只把临时目录的检查器换为项目版，22/22 通过。发行包未改，测试目录已自动释放 |
| `node --experimental-strip-types tools/echo8-catalog.mjs` | 退出 0。核对 30 个插件、195 条能力、39 份文档及原生脚本名与顺序 |
| `pnpm run typecheck`、`pnpm run lint` | 经项目版 run_step 独立调用，各退出 0。已核对更换启动入口后使用原 package.json 脚本 |
| `node --experimental-strip-types --test --test-name-pattern="^native v1" tests/kernel-contract.test.ts` | 5/5。首版夹具遗漏空会话换书确认，等待超时。补走原确认命令后通过。成功样本本机定向一轮约 66 ms，包含生成、迁移、编辑、另存与独立重开。详见 [B15–B19](behavior-baseline.md) |
| `pnpm run test` | 退出 0。11 项技能导航、1,568 项 Node 测试全部通过，无跳过或取消。包含上述 5 项。注册审计通过，托管 29/30、便携 30/30 活跃，审计网络请求为 0 |

T0 通过隔离子进程验证首项失败、浏览器失败、启动异常、构建失败和最后一项失败。前置拒绝时无子任务，失败后不再调用后续命令，已有模拟成品未被覆盖。全部成功时按顺序各执行一次。仅指令冲突 IC-03 关闭，未代填真实项目审批。

Windows 的 node --run 最小复现仍返回 0xC0000409。项目改用 pnpm run，Windows 解析本机 pnpm.cmd。前次最小复现临时包改为非 package.json 后缀，避免被 pnpm 探测为新工作区成员。验证子进程优先尊重显式存储布局，否则从现有 pnpm 元数据恢复布尔布局选项。禁止 Corepack 联网取包，依赖不一致立即失败。没有执行重装或改动全局配置。实测采用离线夹具与已安装依赖，未开启构建及浏览器流程。

本次核对 157 项工作区快照。项目修改集中在验证工具、验证配置和知识记录，另新增项目回归脚本并在既有内核测试末尾追加用例。运行 pnpm 后，Git 忽略的 node_modules/.pnpm-workspace-state-v1.json 更新了校验记录，项目成员及存储布局符合原配置。依赖清单、锁文件、CI、技能、发行包与便携成品摘要不变。没有修改产品实现，未做 Git 暂存或提交。

## 历史记录 · V1.3 预检后独立检查

| 命令或检查 | 结果与覆盖 |
|---|---|
| `python -B -m unittest discover -s ../../ai-engineering-kit/tests -v` | 退出 0，22 项通过。使用临时目录中的隔离样例，覆盖工具本身，未对真实项目写入审批 |
| `node node_modules/typescript/bin/tsc --noEmit --incremental false` | 退出 0，无产物或增量缓存写入 |
| `node --run lint` | 两次异常退出，Windows 返回 -1073740791。Python 子进程在独立临时 package 中用 `node --run smoke` 仅调用 node --version，返回 3221226505，均为 0xC0000409。未定位启动器根因，未推断其他五个命令已经执行 |
| `node node_modules/eslint/bin/eslint.js . --ignore-pattern dist --ignore-pattern .next` | 退出 0，沿用项目 lint 的完整参数直接执行 ESLint。保留上行失败记录 |
| `node --experimental-strip-types --test --test-concurrency=2` 加下列文件 | 退出 0，273/273 通过，失败、取消、跳过均为 0。约 77.7 秒。使用本机夹具复核 B01–B13 相关断言，不含浏览器 |
| `python -B tools/governance.py check` | 退出 0，结构检查通过。扫描 654 个 JS/TS 文件、3,211 处相对导入匹配，配置有 13 条禁止导入规则。提示指令 blocked、架构与 Brownfield 记录仍为 draft |
| `node --experimental-strip-types tools/echo8-catalog.mjs` | 首次退出 1，历史文件引用见下文。修正后退出 0。30 份插件清单、195 条能力声明与项目目录一致，39 份文档的本地引用、接入证据路径和脚本名称通过检查 |

定向测试输入为 tests 目录下的 13 个文件，每个名称追加 .test.ts，按下列顺序传入。检查过程启用 ECHO8_OFFLINE_TESTS=1，关闭 Wrangler 指标。云书籍走本地 Worker 与夹具。

```text
architecture-boundary  audit-boundaries  kernel-contract
junction-movement  markdown-export-metrics  file-write-coordinator
persistence-barrier-checkpoint  workspace-persistence
ai-collaboration-execution  assistant-workflow-lifecycle
cloud-book  cloud-book-packing  markdown-shortcuts
```

## 首轮接入验收与工具限制

- 第一次目录检查发现仓库 AGENTS 将旧版 pycorrector-data.generated.ts 写作当前可用路径。核对实际[生成脚本](../../scripts/generate-pycorrector-text-assist.mjs)后，保留禁改约束、历史文件名和所在目录，将现行输出单列。未重建生成物，未调整检查器或忽略项。
- 另行以 Python 核对三级入口、知识库和相关文档的相对链接，解析项目目录全部 7 份 JSON 并检查重复键。核对 26 个指令来源、4 项冲突引用、68 项技能来源及摘要，确认 IC-03 单独开放。宿主未公开的实际加载行为仍为 unknown。
- 45 个模块条目含 15 项系统职责与 30 个插件。按插件清单计 459 个命令、65 个查询。195 条能力声明含 191 条插件声明和 4 条内核注册，按实际契约名去重为 160 个。数量不代表每项行为已经实测。
- 对比 V1.3 合并前的 45 项归档与 96 项摘要。发行包 50 个文件、仓库 .agents 下 45 个文件、包清单、锁文件、CI、成品和纠错规则保持原样。档案仅 4 项字段发生增补或版本变化。V1.3 新增 10 个文件、修改 7 个，含工作区入口。自首轮开始，产品仓库累计 5 个已跟踪文件修改、48 个未跟踪文件，另有外层两个入口。业务源码与测试没有 Git 变更，无暂存。未对个人数据做内容扫描。
- `git diff --check` 退出 0。Git 提示已有跟踪文件下次写入可能按配置从 LF 转成 CRLF。未调整行尾配置。Git 只对本次进程指定实际仓库为可信目录，未修改全局配置。

[检查器](../../tools/governance.py)负责结构、记录一致性和配置中的依赖规则，不能证明实际审批、宿主选择、模块所有权或运行时正确性。扫描范围限 src，正则解析不覆盖所有动态导入、别名、云端和跨进程依赖，原有 AST、注册及浏览器测试继续保留。安装器会复制源目录下的 docs 与 tools，后续接入其他项目应使用干净发行包。

[目录检查](../../tools/echo8-catalog.mjs)比较两个启动入口、磁盘发现结果、声明及内核构造阶段的能力注册，只读检查引用。不会启动内核或打开资料。可加 `--preview` 将候选数据输出到标准输出，逐项审阅再更新目录，保留手工维护的系统职责、状态与证据。清单中的 required_by 和 optional_for 不覆盖动态调用。

## V1.1 暂停前的证据

以下是同一源码提交下前一轮记录。首轮 pnpm 发现 enableGlobalVirtualStore 差异，typecheck、lint、test、test:e2e 均在启动前因拒绝重建依赖目录退出 1。随后仅对该命令环境设置 pnpm_config_verify_deps_before_run=warn，使用已安装依赖离线执行，未修改全局配置。原始结果和重试分开保留。

| 项目 | 当时结果 |
|---|---|
| 工具与静态验证 | V1.1 工具自测 14 项通过。pnpm 的 typecheck 和 lint 各退出 0 |
| pnpm 的 test | 退出 0。11 项技能导航回归和 1,563 项 Node 测试通过。注册审计为便携 30/30、托管 29/30 活跃，各 47 个动作、98 个快捷键、6 组，网络请求为 0 |
| test:e2e 托管 Chromium | 首轮 14 workers，438 项中 411 通过、27 失败，退出 1，包含超时和断言失败。仅复跑失败集，2 workers 下 27/27 通过，退出 0。两轮结束时均需收尾本地服务。尚无一次完整通过证据 |
| build:portable | 当时构建退出 0，Vite 有超过 500 kB 的分块警告。HTML 3,682,651 字节，SHA-256 为 d3d7493719f2827400c9c5f87ec6486aace6677d2b3e6ef157ba6eeb0ebb50ed，构建前后相同。规则文件和校验表未变 |
| test:portable 与托管完整复跑 | 4 workers 分别计划 229、438 项，因用户暂停而中断，未获完整结果。不计通过 |

## T0、T1 结束时的未执行项

未执行真实项目 `check --ready` 或 `verify`，档案和 Brownfield 接入仍未整体批准。本批单独执行目录、类型、lint、定向及 Node 测试。T2 的 test:e2e、build:portable、test:portable 仍需另行确认，未重建成品。普通检查通过不能证明应用和发布就绪。

未执行新会话自动加载回归、远端 CI、跨浏览器全套、正式性能门禁、联网审计、付费模型、真实用户文件读写、生产备份恢复或部署。建议按[提案](transition-plan.md)推进完整托管、便携验证。

## 编辑器浮窗与可选置顶 · 2026-12-15

本会话按负责人新增功能授权完成 ADR-0274。最终源码通过类型检查、lint 和目录检查，未修改依赖或强制门禁。pnpm 默认依赖预检因本机 enableGlobalVirtualStore 差异要求重装，首次命令在启动前退出；后续仅为命令设置 pnpm_config_verify_deps_before_run=warn，使用已安装依赖，不更改持久配置。Chromium 安装核验已执行，本机缓存可用。

| 检查 | 实际结果 |
|---|---|
| typecheck、lint | 最终退出 0 |
| test | 1575 项单元测试与 11 项技能导航测试通过，注册审计通过，未发起网络请求 |
| test:e2e | 最终 4 workers 完整执行 445/445，通过，零跳过与重试；本地独立 vinext 服务，PLAYWRIGHT_EXTERNAL_SERVER=true |
| test:performance-browser | Chromium 1/1，通过，覆盖 2000 节点、1600 连线和 2000 万字符 |
| build:portable | 退出 0，重建 Echo-8.html 和校验表，3692041 字节 |
| test:portable | 真实 file://，4 workers 完整执行 236/236，通过，零跳过与重试；ECHO8_ACCEPTANCE_BOOK 仅指向既有 synthetic-45.e8 合成书 |
| governance.py check、echo8-catalog.mjs | 退出 0，结构及目录通过。658 份源码、30 个插件和 195 条能力声明；静态检查的范围限制保持原样 |
| git diff --check | 退出 0 |

本机忽略目录 test-results 保留 editor-window-unit-final.log、editor-window-hosted-clean.log、editor-window-performance.log、editor-window-build.log 与 editor-window-portable.log。浏览器场景输出分别在 editor-window-hosted-clean 与 editor-window-portable，附带实际浮窗及置顶截图。文件摘要收录于 editor-window-delivery-evidence.json。

过程中的失败已修正并重新验证。门户包装使旧直接子元素定位失效，同时影响窗格宽度测量，已保持原断言语义并修正定位，新增浮窗时分隔条拖动回归。已有普通窗格不应在进入沉浸时再次搬动 DOM，已令返回画布操作幂等，原生全屏退出回归先连续 3/3，再在最终 445 项全量中通过。窗口提前卸载恢复与迟到置顶取消也有单元测试。主界面视觉差异核对仅为新增浮窗图标的 39 个像素，更新对应 Chromium 基准图，未放宽图像断言。

未降低默认浏览器沙箱。最终 236 项便携回归验证 file:// 中真实普通浮窗与 Document Picture-in-Picture。实际操作系统跨软件遮挡、原生中文候选窗口、真实用户交付书及生产环境尚未人工验证。构建有既有单文件体积警告，不影响构建成功或离线资源检查。

HTML SHA-256 为 6af8430f5a80a728b22a1e286c78282b18293e5cf684e202e66da6c5a81a9ab8。个人配置文件未修改。测试服务已结束，清理了本次本地开发服务生成的临时数据库。未提交、推送或部署。

## 浮窗问题修复与极简界面 · 2026-12-15

负责人反馈实际窗口缩放裁切文字、置顶无效及编辑时文字消失，并要求浮窗仅保留正文、关闭和置顶。沿用本会话授权与 ADR-0274，未更改应用公开命令或持久格式。前一轮固定 Playwright 视口遗漏了实际桌面窗口的宽度和原生置顶创建问题，本轮新增真实窗口覆盖。

实际 340 像素窗口的内容宽度为 324 像素，修复前正文为约 549 像素且置顶按钮在视口之外。修复编辑器网格列最小内容宽度后，正文可随窄窗换行。普通浮窗去掉节点标题、格式栏、导出、返回与统计，仅保留正文和两个按钮。关闭浮窗恢复原画布编辑会话。主界面仍保留原工具栏。

最小可见 Chromium 页面确认，由辅助弹窗自身调用 Document Picture-in-Picture 会卡住，主画布调用则成功。修复后用户在浮窗的同次点击同步调用主画布 API。新增 headless:false Chromium 用例通过真实 340 像素窗口及原生画中画句柄、picture-in-picture 显示模式检查，再切回主页面继续输入、取消置顶并读回。

| 检查 | 本轮最终结果 |
|---|---|
| typecheck、lint | 退出 0 |
| test | 1575 项单元测试、11 项导航测试及注册审计通过 |
| test:e2e | 448/448，Chromium，4 workers，完整通过，零跳过、零重试 |
| test:performance-browser | 1/1，2000 节点、1600 连线、2000 万字符场景通过 |
| build:portable | 退出 0，重建 HTML 与校验表，3692788 字节；保留已有单包体积警告 |
| test:portable | 真实 file:// 完整通过 239/239，4 workers，零跳过、零重试；使用既有 synthetic-45.e8 合成书 |
| governance.py check、echo8-catalog.mjs、git diff --check | 退出 0，结构及目录验证的既有限制不变 |

9 项窗口场景覆盖精简界面、格式及撤销接续、关闭恢复、弹窗拦截、置顶拒绝、窗格分隔条、260/320/480/800 像素反复缩放、逐字键入、中文组合替换、换行和删除，以及可见桌面原生置顶。便携与托管共用用例。文字消失未复现为已提交正文被清空，已修正明确复现的视觉裁切；输入路径和返回后原文读回均通过。测试期间曾尝试暂停主画布帧回调作额外诊断，该探针也未复现内容清空，未据此改动正文写入语义。

本机 test-results 留存 window-fix-unit-final.log、window-fix-hosted-final.log、window-fix-performance.log、window-fix-build-final.log 和 window-fix-portable-final.log。原生可见窗口截图在 window-fix-portable-final 下，另有复现与最小页面探针。window-fix-delivery-evidence.json 记录关键源码、产物及日志摘要。旧辅助弹窗路径曾有可见桌面失败，修复后新增回归在托管与便携全量中均通过。

普通弹窗的原生标题和地址栏仍由浏览器显示，网页不能完全隐藏。实际用户使用的个人 Edge、原生手写输入法及其他软件遮挡情形没有逐一人工验收。桌面工具在独立测试窗口中输入长中文确认可见，跨软件遮挡人工检查受工具状态和用户输入干扰，未将 API 自动化等同于该项人工通过。

本次 HTML SHA-256 为 cb522cdb5e3087f8371e04431d2a713de069536e79eb4ea56ec84deb6463af48。未改依赖、强制门禁、个人书籍或配置，未推送或部署。本次服务与额外独立浏览器已结束。

## 纯正文浮窗与置顶退役 · 2026-12-15

按负责人本会话截图及“删除吧，置顶没用。关闭按钮重复”要求，取消置顶功能及应用内关闭按钮，保留普通浮窗及系统标题栏关闭。editor 和共享 UI 拥有此次变更，正文、书籍格式及应用指令保持兼容，临时窗口意图升级为 v2，旧 v1 意图忽略，见 ADR-0274 当前有效修订。清理了画中画创建、挂起、停放、取消和恢复逻辑，以及已无调用方的图标和样式。

| 检查 | 结果 |
|---|---|
| typecheck、lint | 退出 0 |
| 定向检查 | 15 项单元检查和 7 项 Chromium 窗口用例通过 |
| test | 1574 项单元测试、11 项技能导航测试及注册审计通过，零网络请求 |
| test:e2e | Chromium 完整通过 446/446，4 workers，零跳过、零重试 |
| test:performance-browser | 1/1，通过原 2000 节点、1600 连线、2000 万字符场景 |
| build:portable | 退出 0，重建 HTML 与校验表，3689744 字节；仅保留已有单包体积警告 |
| test:portable | 真实 file:// 完整通过 237/237，4 workers，零跳过、零重试；使用原 synthetic-45.e8 合成书 |
| governance.py check、echo8-catalog.mjs、git diff --check | 退出 0，沿用原静态检查的范围限制 |

窗口回归保留正文、格式及撤销接续、系统关闭恢复、父页面导航、所有者卸载、弹窗拦截、分隔条、窄窗换行、组合输入、删除及真实桌面窗口测试。仅退役置顶专属场景，新增 v2 生命周期及旧 v1 意图不触发操作的单元验证。可见桌面 Chromium 与 file:// 场景均断言浮窗没有应用按钮。产物核对 documentPictureInPicture、置顶浮窗、关闭浮窗 三处字符串均不存在，打开浮窗入口仍存在。正文及历史无迁移。

本机忽略目录 test-results 保留 text-only-floating-unit.log、text-only-floating-hosted.log、text-only-floating-performance.log、text-only-floating-build.log、text-only-floating-portable.log 和 text-only-floating-delivery-evidence.json；实窗截图在 text-only-floating-directed 与 text-only-floating-portable 下。本轮仅 Chromium。曾在改写测试时有语法错误，已修正后完成最终类型、lint、单元和双入口全量验证，未降低断言。

HTML SHA-256 为 b2a9336c24e6ab488e2422736f72c5557e0f4afd9a95e9c6d8e42e51d515ae6d。普通浮窗的浏览器原生标题栏、地址栏保持浏览器控制。本地测试服务已停止，未修改用户书籍、依赖或强制门禁，未推送或部署。

## FRAMELESS-DESKTOP-20261216

历史记录：ADR-0278 当时通过 1609 项单元、451 项托管、239 项便携、开发与打包各 4 项原生窗口测试及性能场景。该入口现已由负责人明确要求及 ADR-0280 整体退役，专用代码、测试和发行物删除；这些结果不代表当前存在原生交付。当前验收见 RETIRE-DESKTOP-20261216。

## EDITOR-INCREMENTAL-20261216

按本会话继续优化授权完成 ADR-0279。editor 在挂载根的 WeakMap 保存有界派生投影，完整窗口语法规划保留，复用未变化的前后段落；语义、装饰、偏移和原生 DOM 不一致时重建对应行。活动行按范围查找，折叠选区不再为取得空文本重复扫描整窗。未增加第二份权威正文，公开消息、UTF-16 坐标、文件格式和历史语义不变。

真实 Chromium 中完成 108 组完整/增量投影对照，涵盖随机修改、围栏、Markdown、Unicode、装饰、窗口偏移、原生 DOM 改动、空行及跨文档移动；一次尾部修改保留 8000 个段落，产生 2 次 childList 变动，投影耗时 13.8 ms。额外检查活动行边界、折叠选区不读取无关段落，以及普通编辑器输入、组合输入、撤销/重做和保存。托管、便携均通过新增编辑场景。临时换回 HEAD 旧渲染器后，节点保留断言稳定失败；随后恢复新实现并完成最终回归，没有删除或降低断言。

旧成品与新成品在同一进程顺序启动 Chromium，禁止外部网络；每种规模先预热 3 次，再采集 12 次原生插入至下一动画帧的样本，样本间走命令队列屏障，并逐次核对每个原文字符。262120 个 UTF-16 单元的起始窗口为全部 15 次插入保留空间，避免跨越 262144 单元窗口边界。这是两份相同负载的本机对照，不直接沿用上轮 262132 单元结果。

| 初始窗口 | 旧成品中位 / p95 | 新成品中位 / p95 | 中位降幅 |
|---|---|---|---|
| 20000 UTF-16 单元 | 28.1 / 32.3 ms | 20.3 / 22.0 ms | 27.8% |
| 262120 UTF-16 单元 | 316.7 / 336.0 ms | 42.0 / 45.0 ms | 86.7% |

证据在本机 test-results/editor-incremental-projection-metrics.json、editor-incremental-input-comparison.json 及同名日志、editor-incremental-contract-negative.log。Node v24.21.0，Windows 本机无头 Chromium、1280×900 视口；不是系统原生输入法延迟，也不代表所有机器或病理 Unicode 容量。D08 已有显著改善证据，约 26 万单元窗口仍超过单个 60 Hz 帧，长期多设备容量债务继续保留。

## RETIRE-DESKTOP-20261216

负责人明确要求停止桌面版更新并删除全部相关内容代码。按 ADR-0280 删除宿主、独立依赖及锁文件、原生桥、共享 UI 原生窗口分支与控件/样式、构建/运行脚本、专用测试与配置、本机发行目录和旧专用测试产物。README 当前操作说明及模块登记已清理；ADR-0278 仅保留取消历史。托管网页、浏览器单 HTML 及普通浮窗继续维护，不改变书籍或持久化格式，没有删除个人书籍或系统用户资料。

| 最终检查 | 实际结果 |
|---|---|
| typecheck、lint | 均退出 0；最终脚本及窗口控制器整理后再次通过 |
| test | 1605/1605 单元通过，工程检查 3 项、Python 检查 10 项及注册审计通过；真实插件 30 个、能力声明 196 条、ADR 280 份 |
| 最终窗口定向回归 | 5/5 通过；普通窗口目标、系统关闭、父页导航和资源释放保留 |
| test:e2e | Chromium 托管 453/453 通过 |
| test:performance-browser | 1/1 通过；2000 节点、1600 连线、2000 万字符场景，输入检查 162.9 ms |
| build、build:portable | 均退出 0，单 HTML 从源码生成；保留构建器原有块体积及静态路由分类提示 |
| test:portable | 真实 file:// 239 项通过、1 项条件性跳过；未配置 ECHO8_ACCEPTANCE_BOOK，故未运行需要 45 张已完成助手卡的交付书样本验收。新增增量输入/组合/历史/保存场景通过 |
| 源码与产物清理审计 | 1139 个运行时/脚本/测试文件无原生宿主残留引用；已删除路径和 package 入口均不存在；102 个托管构建文件及单 HTML 无原生桥/控件残留，单 HTML 无测试专用入口 |
| governance.py check、echo8-catalog.mjs、git diff --check | 退出 0；静态检查沿用原有范围限制 |

HTML 为 3711887 字节，独立 SHA-256 为 3d836fbae1d0f4fda0754d7eff510af6412e8bfa0e50c1d56b78ea0a1ca96020，与 artifacts/SHA256SUMS.txt 一致。清理证据见 test-results/retire-desktop-audit.json、retire-desktop-artifact-audit.json；最终日志使用 retire-desktop- 前缀。

桌面专用测试随已取消产品入口删除，不计作当前通过或跳过。浏览器文件选择器的 desktop 目录枚举、浏览器兼容数据依赖和 Chromium 桌面视口配置继续按原有职责保留。最终核对身份后关闭本轮 3065 测试服务；未提交、推送、部署或操作个人资料。范围为本机 Chromium 与合成数据，未扩充为跨平台或生产恢复认证。

## ARCHITECTURE-ACCEPTANCE-20261216

依据负责人继续完成十项目标的授权、ADR-0281 与 ADR-0282，本轮最终验收 **10/10 PASS**。当前范围为 Chromium 托管网页、浏览器单 HTML、受管内置插件、同内核两套完整 UI，以及真实 IndexedDB/磁盘 SQLite 替换；判据与必需用例见 [可执行矩阵](architecture-acceptance.json)。这是当前实现与已登记场景的验收结果，后续功能继续由普通测试、全量流水线及最终报告保护。

| 目标 | 结果 | 本轮证据 |
|---|---|---|
| G01 核心可演进 | PASS | 插件声明通用外置记录，核心不再硬编码业务命名空间；不同命名空间同键及缺失插件恢复 |
| G02 接口相对稳定 | PASS | 版本化正文能力、创建请求与七项查询按键推导；错误类型、无效输入与兼容行为验证 |
| G03 业务可插拔 | PASS | 停用关闭准入并终止真实工作线程，其他所有者独立运行，清理期间新任务拒绝，重新启用不重复注册 |
| G04 能力可组合 | PASS | 多提供者及跨所有者计划原子提交，权限拒绝、缺失提供者与失败回滚 |
| G05 操作可复用 | PASS | 操作目录与公共指令复用，DOCX/技能包共享 ZIP 写入，Token 估算与窗口监听收口 |
| G06 状态可协调 | PASS | 日志接纳序号、来源修订、编辑草稿与历史一致性，取消及迟到结果隔离，大画布原预算通过 |
| G07 UI 可替换 | PASS | 同一活内核切换两套完整布局，正文、历史、身份、焦点及保存接续；便携草稿恢复 |
| G08 数据可迁移 | PASS | 本机检查点旧 v2/新 v3、未知插件、损坏/过新输入、Unicode 跨块完整性、原生书籍读写 |
| G09 基础设施可替换 | PASS | 真实 IndexedDB 与磁盘 SQLite 执行相同存储契约及内核恢复，未用内存假后端替代 |
| G10 架构可验证 | PASS | 语义边界、协议收敛及浏览器目标门禁，规则正反例，同源码/成品摘要核验，CLI 拒绝旧证据 |

| 最终检查 | 实际结果 |
|---|---|
| typecheck、lint | 均退出 0，分别生成当前源码完成证据 |
| test | **1618/1618** 单元通过；Python 负例 10 项、知识治理 3 项及注册审计通过，注册检查零网络请求 |
| 工程目录 | 30 个插件、196 条能力声明（192 条插件、4 条内核）、282 份 ADR、1 个已审项目技能 |
| test:e2e | Chromium **453/453**，4 workers，6.3 分钟，无跳过、无重试 |
| test:performance-browser | **1/1**，2000 节点、1600 连线、2000 万字符，原阈值不变 |
| build、build:portable | 均退出 0；单 HTML 从源码重建，保留构建器原有体积和路由静态分类提示 |
| test:portable | 真实 file:// **240/240**，4 workers，3.3 分钟，无跳过、无重试；使用既有 synthetic-45.e8 合成书，45 张完成卡全部打开且无模型请求 |
| test:architecture:report | 十项全部 PASS，所有阶段及必需用例属于相同源码，成品摘要匹配 |
| 依赖审计 | 本会话已执行生产依赖审计，所有严重级别均为 0；此后未更改依赖或锁文件 |

压力记录：打开 2237.3 ms、小地图 249.7 ms、框选 192.9 ms、选择 170.0 ms、编辑器打开 207.1 ms、输入检查 156.6 ms。这是原场景单次预算验证；不把它当作连续输入帧延迟或所有机器的容量保证，先前增量投影对照仍见 EDITOR-INCREMENTAL-20261216。

本轮主要实现包括：跨 UTF-16 块的 UTF-8 编码修复；记忆分块导入及归档引用复用；有界 XML/ZIP 流式 Word 导出；按所有者隔离的 Worker 与停止准入；通用版本化检查点记录；共享强类型请求和查询；重复算法与全局监听收口。新增类型、取消、真实工作线程、流式完整性和架构负例覆盖这些路径。

本机检查点 v3 保持数据库物理 schema 5，兼容读取旧 v2 与内联记录；`.e8`、云端和标准历史格式不变。`content.createPlan@1` 兼容增加与 body 互斥的 bodyChunks。仅支持 v2 的旧程序不能直接读取新本机检查点，降级前须导出 `.e8` 并在独立会话验证读回。258 条已有根弱类型契约作为显式兼容清单保留，允许收紧，禁止新增或扩大；不宣称全部旧协议已完成强类型迁移。

负责人要求的浏览器退役已覆盖专属配置、沙箱/诊断脚本、专属单元、截图、旧打包入口、文档及忽略目录内相关诊断：删除 18 个产品文件及 31 个本机诊断路径，清除历史文档兼容片段并修复索引和失效引用。当前项目文件名及维护文档没有退役引擎引用。Chromium 自身的目录导入、滚动条等平台前缀 API 按现有功能保留；未删除个人浏览器或工具共享缓存。工程技能仍为已登记的 echo8-engineering，V1.4 流程；先前误执行源自残留门禁，已同步指令、工作流和 CI 并添加目标约束负例。

源码摘要：`ee93feccab0bed9dba3f4bb0391063ad61abc986f93a05d1bf15e13e375ab39f`。`artifacts/Echo-8.html` 为 **3716728 字节**，独立 SHA-256 `c1f9efb027ed9ca50bfd7240d6d59d3971c4fb7eec3cfd9af36d8c34c514a062`，与构建证据及 SHA256SUMS 一致。

本机证据为 `test-results/architecture/{unit,hosted,performance,portable,build,goals}.json`、各 stage 完成记录、`report-stale-negative.json`；日志使用 architecture-*-chromium 前缀。在新便携套件完成前实际调用最终 CLI，旧便携证据被拒绝；待同源码套件完成后才输出十项 PASS。CI 已接入相同最终报告及证据上传，本轮未远程运行 CI。原 173 个未提交文件均有本机校验归档且仍存在；本轮测试服务已核对身份关闭，未提交、推送、部署或操作个人资料。原生输入法、病理 Unicode 容量、真实账户混部和生产云恢复继续按已记录范围另验。


## residual-completion-20261217

按 [ADR-0283](../ADR-0283-CURRENT-ARCHITECTURE-CLEANUP.md) 执行本轮四项遗留闭环与当前版本清理。当前结果以下方最终验收为准；上文 2026-12-16 的兼容清单、旧格式可读及历史数量不再代表现行实现。

| 当前范围 | 改动及唯一所有者 | 验收入口 |
|---|---|---|
| 弱类型协议 | commands/queries/capabilities 共享具体契约；按键推导、必填参数、所有者校验；删除 requestContract 等双套 SDK、旧偏好/动作入口、根弱类型豁免 | capability-contract-types、architecture-goals、current-project-data；普通 test 自动要求根 unknown/any 为零 |
| 未提交输入崩溃保护 | 核心 local-buffers 提供真实持久确认、合并及原子 CAS；editor 拥有格式、冲突判断与恢复事务；托管日志确认和 fresh-session 文件确认各自退役输入记录 | local-input-buffers、editor-uncommitted-drafts；托管和 file:// 共用 editor-crash-scenario，直接触发 Chromium Page.crash 并跨第二次崩溃核对 Unicode 原文 |
| 大模块职责 | AI manifest 与 memory-maintenance、文件 manifest、画布 node-drag-controller 分离；删除原实现和迁移链。AI 主模块 1781→1224 行，CanvasSurface 1742→1446，import-export model 1387→1249，text-node plugin 1444→1268 | 架构静态边界、真实注册检查（两种装配）、生命周期、拖动/组合事务/历史浏览器回归 |
| 大文本性能 | Markdown 语法规划与 DOM 投影分离，复用未变化段落；本机缓冲合并写；删除未消费的词数协议和无界分词缓存；字素状态压缩及跨块高代理延后 | markdown-plan-incremental（1000 次随机变更）、Markdown DOM 差分、unicode-streaming-capacity（8 Mi 个组合符）、原压力预算、同进程成品输入对照 |
| 当前版本清理 | 删除插件旧迁移/retired-data scrubbers、旧内联正文、旧本机检查点读取、旧云端 v1 传输/format 2 编解码/R2 字段/自动转换、过期功能快照与生成脚本；AI 个人偏好只用 schema 2；控制库只初始化 schema 4 | current-project-data、cloud-book、cloud-installation-lease、control-schema、普通注册/目录/知识检查 |

本轮新公共协议包括 LocalBufferPortV1、EditorInputReference/恢复回执、file.document.written@1 及带 restoresSession 的 persistence.barrier@1；统计入口改为 content.statistics@3、statistics.current@2。当前书籍容器仍为 native v2，正文 storageVersion 2、本机检查点 v3；不提供旧版本转换。数据 Worker release 11、控制库 schema 4 只在本地验证，未部署。控制库 SQL 从同一声明生成并自动校验相等，不手工维护双份结构。

源码清理未操作个人书籍、原数据库、实际账户、远程服务或共享缓存。开始时的 399 个已有文件已按 SHA-256 归档在忽略目录 local-data/maintenance/residual-completion-20261216/before，允许按本轮明确退役范围删除旧源码。当前成品仅由 build:portable 生成。

清理后的全量回归发现并修正了过期夹具：连线数据版本统一引用公开常量；三项云端界面场景改用当前 format 3 的 head/uploads/blocks/commit 夹具并校验实际分块清单；启动损坏场景由当前 externalizeCheckpointRecords 生成检查点，只注入正文长度错误。云端保存动画用真实新增内容触发写入。只读接管、重命名、删除、安全进入及显式清理的原断言保留，没有恢复 v1 传输、旧内联检查点或扩大兼容范围。旧兼容专属用例随入口退役，未计作通过或跳过。四项修正后的定向场景先通过，再运行完整套件；初次失败日志保留为 test-results/residual-hosted-before-current-cloud-fixtures.log。

最终验收 **10/10 PASS**，四项指定遗留在当前版本与 Chromium 范围内完成。证据由最终源码摘要绑定，不复用本节之前的数量或中途定向结果。

| 最终检查 | 实际结果 |
|---|---|
| typecheck、lint | 均退出 0，完成证据与最终源码一致 |
| test | **1593/1593** 单元通过；Python 治理负例 10 项、知识检查器 3 项及两种装配注册检查通过；注册检查零网络请求 |
| 工程目录 | 30 个插件、194 条能力声明、283 份 ADR、1 个已审项目技能；根弱类型契约 **258→0** |
| test:e2e | Chromium 托管 **454/454**，4 workers，7.2 分钟；零跳过、零重试 |
| test:portable | 真实 file:// **241/241**，2 workers，6.1 分钟；零跳过、零重试。当前格式合成书 45 张完成卡均打开，无模型请求 |
| test:performance-browser | **1/1**；2000 节点、1600 连线、2000 万字符，保留原预算与断言 |
| build、build:portable | 均退出 0；单 HTML 由当前源码重建，保留构建器的单包体积和静态路由分类提示 |
| test:architecture:report | G01–G10 全部 PASS；类型、lint、单元、托管、file://、压力和成品摘要一致 |
| git diff --check | 退出 0，无空白错误 |

压力实测：打开 2235.9 ms、小地图 187.4 ms、框选 224.4 ms、全选 227.4 ms、编辑器打开 267.7 ms、输入检查 155.3 ms。该用例验证原大画布预算；连续输入帧延迟使用下方独立成品对照。

最终旧/新成品在同一 Chromium 进程顺序测量，每档 3 次预热、12 次采样；每次核对完整原文、用命令屏障隔开提交，阻止外部网络。

| 初始窗口（UTF-16 单元） | 本轮前成品中位 / p95 | 最终成品中位 / p95 | 中位变化 |
|---|---|---|---|
| 20000 | 16.8 / 21.5 ms | 18.9 / 22.5 ms | 增加 2.1 ms（12.5%），本次未显示改善 |
| 262120 | 41.3 / 42.6 ms | 33.2 / 35.6 ms | 降低 8.1 ms（19.6%） |

大窗口优化的验收依据包括上述改善、8000 段落节点保留、1000 次增量语义对照，以及 8 Mi 组合符计数精确且代表状态有界。2 万单元结果如实保留，不以中途更有利的样本替换；本机单次 12 样本不能证明各规模的长期延迟。大窗口仍超过一个 60 Hz 帧，当前目标没有增加单帧承诺。D08 的本轮大窗口与病理 Unicode 缺口关闭，多设备长期容量和原生系统输入法延迟仍须具体场景另验。

最终源码摘要为 `afc69d19face8e83292f195600c6ee4a4ba17a00849a647af7692bbe6ea69592`。`artifacts/Echo-8.html` 为 **3708973 字节**，独立 SHA-256 `0306defe674b210274ba989c205139ef4249f965b000b7e95ed21cd1969c8844`，与构建证据及校验表相同。

本机机器证据为 `test-results/architecture/{unit,hosted,portable,performance,build,goals}.json`、stage 完成记录及 `test-results/residual-completion-acceptance.json`。详细日志使用 `residual-final-` 前缀；协议根类型记录为 residual-protocol-acceptance.json，最终成品输入对照为 residual-editor-input-comparison.json。全量证据不齐时实际最终 CLI 返回 1，保留 residual-report-negative.log 与 architecture/residual-incomplete-negative.json；只有最终同源码完整通过后才重新生成 PASS 报告。

当前交付不含旧书转换或退役浏览器。数据 Worker release 11、控制库 schema 4 未部署；未操作个人书籍、实际云账户或生产数据库。没有远程 CI、生产环境混部/灾备、系统原生输入法或多设备长期延迟的实测结论。新增功能继续由普通 test 与 CI 强制执行现有边界、零弱协议及证据有效性检查，按新增行为补用例，不需要每次从头手工审查整个仓库。

最终文档补齐后，治理与知识检查再次通过（47 份知识文档、283 份 ADR、1 个已审技能），git diff --check 为 0。已核对完整命令行并关闭本轮 3073 测试服务；工作树未提交、推送或部署。


### 十项目标的本轮变化与验收映射

本表描述本轮变化；G01–G10 已由同源码 goals.json 和上方完整检查确认 PASS，静态映射不替代执行。

| 目标 | 本轮落地 | 必需证据与遗留判据 |
|---|---|---|
| 1 核心可演进 | 删除插件迁移链和业务旧字段清洗；当前插件数据检查只识别声明的版本/所有权；通用缓冲与检查点不解释正文 | [架构边界](../../tests/architecture-boundary.test.ts)、[通用检查点](../../tests/checkpoint-preparation.test.ts)；不允许核心导入业务实现 |
| 2 接口相对稳定 | 全部公共根请求/结果具体化，必填参数及键推导一致；版本变更只保留当前入口 | [类型反例](../../tests/capability-contract-types.test.ts)、[版本拒绝](../../tests/current-project-data.test.ts)、普通架构零弱类型检查；无历史豁免 |
| 3 业务可插拔 | 新缓冲准入、后台 IO、UI 插槽和恢复动作受插件权限与资源登记控制；停止后不接纳新操作 | [生命周期](../../tests/worker-lifecycle.test.ts)、[内核契约](../../tests/kernel-contract.test.ts)、[缓冲重启](../../tests/local-input-buffers.test.ts)；不得残留贡献/监听 |
| 4 能力可组合 | 恢复通过现有 content 所有者创建/增量计划和核心事务，跨窗口锁与存储 CAS 协同 | [恢复冲突与去重](../../tests/local-input-buffers.test.ts)、内核组合事务/失败反例；一个恢复动作只有一次文档历史提交 |
| 5 操作可复用 | UI/快捷键/受控操作共用同一指令和具体协议；Markdown 规划、流式计数及云端当前格式各一份实现 | [工作区动作](../../tests/workspace-actions.test.ts)、[流式产物](../../tests/streaming-artifacts.test.ts)、两种真实装配注册检查 |
| 6 状态可协调 | 输入持久确认、文档修订、恢复去重、原子删除、文件写入身份检查，防止旧完成清除新输入 | [缓冲/CAS](../../tests/local-input-buffers.test.ts)、[真实崩溃](../../e2e/helpers/editor-crash-scenario.ts)、[原压力预算](../../browser-performance/extreme-canvas.spec.ts) |
| 7 UI 可替换 | 新输入保护使用统一 bottom.status 和 modal 插槽；没有第二份编辑状态或私建全局 DOM | [两套完整外壳](../../e2e/architecture-replacement.spec.ts)、[编辑恢复](../../e2e/helpers/editor-draft-recovery-scenario.ts)及单 HTML 同场景 |
| 8 数据可迁移 | 当前书籍跨运行时读回、未知所有者记录保留、旧/损坏格式拒绝；取消旧版本升级承诺 | [当前格式负例](../../tests/current-project-data.test.ts)、[Unicode 容量](../../tests/unicode-streaming-capacity.test.ts)、文件/云端原文完整性及 file:// 当前 45 卡合成书；无旧书兼容遗留 |
| 9 基础设施可替换 | IndexedDB 和磁盘 SQLite 使用同一存储算法；新增原子单记录替换在原生事务内执行 | [SQLite 契约](../../tests/sqlite-persistence-store.test.ts)、[真实 IndexedDB](../../e2e/architecture-replacement.spec.ts)、缓冲磁盘重开及浏览器崩溃验证 |
| 10 架构可验证 | 普通 test/CI 强制检查零弱根协议、边界、登记、知识和 Chromium；完整阶段及源码摘要过期即拒绝 | [检查器正反例](../../tests/architecture-goals.test.ts)、test:architecture:report；未来功能仍需其行为测试，无需重复从头手工审查整库 |

## module-acceptance-20261217

本节561/129分类及其源码证据为上一轮历史记录；原129项的不适用性复核发现13项分类过宽，已由[na-review-20261217](#na-review-20261217)及[逐项清单](module-na-review.md)修正。不得将历史分类当作当前验收结果。

按 [ADR-0284](../ADR-0284-PER-MODULE-ARCHITECTURE-ACCEPTANCE.md) 执行负责人逐模块审查授权。原系统级 10/10 记录不等于每个插件或内部模块已经独立验收；本轮用 [职责矩阵](module-acceptance.json) 和[判定说明](module-acceptance.md)补齐这一缺口。矩阵共 69 个模块：30 个插件、19 个内核模块、20 个底层模块，覆盖 734 个运行代码、样式和 SQL 文件；每文件有唯一最终所有者。690 项判断中，561 项适用、129 项有不适用原因，不把不适用计作测试通过。

| 审查发现 | 整改和证据 |
|---|---|
| 只有系统级验收，缺逐模块职责和独立证据 | 新矩阵逐项记录判据、原因和实际命名用例；每个目录模块、插件和运行源码都必须覆盖，未知插件目录不能落入装配层兜底。普通架构检查和最终报告共同校验 |
| 停用后旧插件上下文仍可登记资源和贡献 | plugin-admission 的原实现负例实际失败，保留 module-admission-before.log；在任何副作用前检查准入，覆盖定时器、注册、任务、网络及能力请求，停用回调和资源清理回调也不能重新分配资源 |
| 旧视图客户端仍可在停用后增加订阅或调用其他能力 | 视图客户端新增订阅、同步/异步能力和查询准入检查；现有释放函数保持可调用，验证资源计数和注册项无残留 |
| 重启会重新接纳旧上下文、旧客户端；迟到注销可删除新资源桶 | module-generation-before.log 与 module-resource-generation-before.log 分别保留原缺陷失败证据。每次激活创建新上下文并增加代次，客户端缓存按代次隔离；资源按桶身份注销并清空释放桶。全部 30 个插件都验证旧回调失效和旧注销不影响新资源 |
| React 停用过渡期间订阅或临时信号抛错 | 完整托管回归的原指令目录用例复现，保留 module-ui-teardown-before.log。失效视图订阅返回空注销、信号丢弃，资源数不增加；业务请求仍拒绝。保留浏览器错误与可用性原断言，未屏蔽覆盖层；修正后原两项场景通过 |
| 清理未完成可重启、重复启动提前返回就绪 | module-startup-before.log 保留三个原缺陷负例。启动复用同一初始化等待；生命周期过渡限制重启。门闩测试核对延迟存储、延迟插件以及 pause/stop/uninstall 三种清理阶段 |
| 生命周期管理与 SDK 工厂混杂 | plugin-manager.ts 从 1033 行收敛为 662 行；plugin-context.ts 独立拥有 472 行的受约束 SDK 装配。生命周期管理器通过显式服务端口传入依赖，没有复制实现、状态或第二内核 |
| 替代外壳夹具缺输入状态和任务通知 | 补齐对应插槽与公共通知；新增真实 Chromium 用例逐一检查当前工具栏按钮、全部设置页及输入状态插槽，在两套布局下不改变文档、历史和身份 |

每个内置插件都有独立的暂停、重复启动、停用及卸载用例；带真实正文和历史，检查所有指令/查询/能力/动作/快捷键注册、资源归零和停用后的拒绝准入，并在卸载后实际撤销重做。所有已注册指令的校验器另外拒绝非法根输入。领域测试按各插件实际职责选择，不用纯算法测试替代语义提供者、统计或索引的真实插件行为。

内核分别核对服务装配、插件/SDK、路由、能力/租约、事务、状态/历史、检查点、输入缓冲、持久化端口与适配器、资源、任务、Worker、网络、交互、UI、权限和诊断。工作线程中的业务任务装配单独归入底层，通用 Worker 服务禁止反向依赖业务实现。底层再按启动/组合、协议、算法、UI/手势/窗口、外壳、交付入口与云端边界划分。

本轮开始时已有的 1034 个工作树路径中 986 个现存文件已按 SHA-256 归档在忽略目录 local-data/maintenance/module-acceptance-20261217/before，没有重置原改动。继续只维护当前 Chromium/格式，不部署、提交或操作个人资料。

最终验收：**系统级 10/10 PASS，逐模块 69/69 PASS**。690 项职责判断中，**561 项适用判据全部通过，129 项明确不适用**；不适用没有计作测试通过。当前矩阵没有缺失证据或未闭环失败项。

| 最终检查 | 实际结果 |
|---|---|
| typecheck、lint | 均退出 0，完成证据与最终源码一致 |
| test | **1701/1701** 单元通过；本轮新增 108 项。Python 治理负例 10 项、知识检查器 3 项及真实注册检查通过；注册检查零网络请求 |
| 模块覆盖 | 30 个插件、19 个内核模块、20 个底层模块；734 个运行代码/样式/SQL 文件唯一归属；233 组命名证据引用，其中 222 组来自完整单元 |
| test:e2e | Chromium 托管 **455/455**，4 workers，7.2 分钟，零跳过、零重试；原指令目录停用场景及新增布局场景均通过 |
| test:portable | 真实 file:// **241/241**，2 workers，6.1 分钟，零跳过、零重试；当前格式 45 张完成卡合成书读回，无模型请求 |
| test:performance-browser | **1/1**；2000 节点、1600 连线、2000 万字符，原预算和断言保持 |
| build、build:portable | 均退出 0，最终单 HTML 从源码重建；保留原构建器的块体积及静态路由分类提示 |
| test:architecture:report | 十个系统目标全部 PASS，69 个模块全部 PASS；每个适用项命名用例、完整套件、阶段及成品均属于同一源码 |

压力实测：打开 2146.0 ms、小地图 240.4 ms、框选 191.4 ms、全选 167.3 ms、编辑器打开 210.3 ms、输入检查 153.5 ms。该场景只验证既定容量预算，不代替连续输入帧或系统原生输入法延迟对照；前一轮小窗口性能限制继续如实保留。

最终源码摘要为 `5f136d41c7c4b396ee45095cb3696dce997d72ac8ffca1159ec6f4e7f6f523b1`。`artifacts/Echo-8.html` 为 **3711371 字节**，独立 SHA-256 `f545b1d3e6dbab44aa636a7e146d4c7e99865ee228280d3b52daab8950ba2e00`，与构建证据和校验表一致。

逐模块机器结果为本机 `test-results/architecture/modules.json`，可读总表及逐项原因在 `test-results/architecture/modules.md`；系统报告为 goals.json，独立核验摘要为 `test-results/module-completion-acceptance.json`。每条证据在唯一矩阵中列明 profile、文件和测试名称。所有阶段、适用判据与成品摘要已独立交叉核对。

最终完整日志使用 module-final- 前缀。原缺陷失败证据为 module-admission-before.log、module-generation-before.log、module-resource-generation-before.log、module-startup-before.log 和 module-ui-teardown-before.log；均经过修复后重新执行完整套件，不把中断、过期、失败或仅定向通过计入最终验收。实际最终 CLI 在证据未齐时返回 1，保留 module-final-incomplete-negative.log 与 architecture/module-final-incomplete-negative.json；只有同源码完整证据齐备后才重新输出 PASS。

本轮未增加旧版本兼容、其他浏览器、第三方执行沙箱、生产云厂商迁移或实际账户操作。未远程执行 CI、部署或生产灾备演练，系统原生输入法及长期多设备性能不由本地测试代证。后续新增功能按所属模块补充行为证据；普通 test 与 CI 持续检查现有模块边界，新增插件/未归属源码、无理由不适用、缺失或失效证据会阻止达标，无需重复从头人工审查全库。

最终文档补齐后，治理、模块/能力目录和知识检查再次通过（48 份知识文档、284 份 ADR、1 个已审技能），git diff --check 为 0。969 个原有未提交文件内容保持原样，另外 17 个在本轮授权范围内更新，无原有现存文件丢失；完整保存比对见本机 module-baseline-preservation.json。已核对完整命令行并关闭本轮 3074 测试服务，工作树未提交、推送或部署。

## na-review-20261217

按负责人要求逐条核对原129项不适用，保留原编号、模块、目标、原理由及复核结论。本机原始矩阵备份在 local-data/maintenance/na-review-20261217；版本化[完整清单](module-na-review.md)列出每条具体职责原因、实际承担者和源码依据。

发现13项分类过宽，撤销不适用：core.G08、core.plugin-context.G07/G08、transactions.G08、clipboard.G08、services.actions.G08、host.G09、bootstrap.G08、book-library.G08、protocols.G07/G09、shell.G09、cloud-wire.G09。它们实际拥有当前数据交接、UI端口或基础设施契约，不能因无数据库、无JSX、纯声明而豁免。当前矩阵574项适用、116项不适用；G03=36、G06=2、G07=30、G08=29、G09=19，其余目标零不适用。

未完成、缺证据、未实测不能作为不适用理由。剩余116项按真实职责缺失判定，并写明委托归属。校验器新增13项职责不可豁免规则；新负例逐项尝试改成不适用并要求拒绝。失败、跳过、缺失、旧源码证据继续阻止达标。本次只修正分类、验证约束和审查记录，未改变产品协议、文件格式或业务实现。

最终验收：**69/69模块、系统级10/10 PASS；574项适用全部通过，116项不适用单独计数**。13处发现是职责分类过宽，已转为适用并补齐指定证据引用；没有把缺证据或未完成当作不适用。原561项适用的判据及证据完全保留，没有任何适用项被降级。

| 检查 | 本次实际结果 |
|---|---|
| 定向分类/证据测试 | 3/3通过；新负例逐一尝试豁免13项真实职责并要求拒绝 |
| typecheck、lint、完整test | 全部退出0；**1702/1702**单元通过，治理、知识、目录、注册检查通过 |
| Chromium托管 | **455/455**通过，4 workers，6.2分钟，无跳过或重试 |
| 真实file:// | **241/241**通过，2 workers，4.6分钟，无跳过或重试；当前45卡合成书，无真实模型请求 |
| 原压力场景 | **1/1**通过；2000节点、1600连线、2000万字符，未调整原预算或断言 |
| build、build:portable | 均退出0；从源码重新生成单HTML，保留既有块体积/路由分类提示 |
| 最终architecture报告 | 同源码69/69模块、574项适用、系统级10/10通过；无缺失、失败、跳过或过期证据 |
| 独立一致性核验 | 原129条、文档129行、唯一编号129个；116条保留、13条改判；原561条完全保留，当前矩阵与逐条文档一致 |

全部阶段、四个测试profile及构建的源码摘要为 `907734034efd069603cdf7c3b16b4474deb4d3ddece423a75f60b02eca203371`。单HTML为3711371字节、SHA-256 `f545b1d3e6dbab44aa636a7e146d4c7e99865ee228280d3b52daab8950ba2e00`，与构建记录及SHA256SUMS一致；产品源码未变，成品内容与上一轮相同。

压力指标：打开2180.8ms、小地图248.5ms、框选184.5ms、全选164.5ms、编辑器226.0ms、输入检查150.9ms。只证明既定本地容量场景，不代证原生输入法、长期多设备性能或生产云灾备。

证据日志使用 na-review- 前缀。实际最终CLI曾因旧便携/性能证据返回1，保留 na-review-incomplete-negative.log 和 architecture/na-review-incomplete-negative.json；原129分类也被更新后的校验器拒绝，见 na-review-original-classification-negative.log。逐项分类负例、缺失/跳过/失败/旧源码拒绝继续生效，不以改写N/A或重复定向测试冒充完整通过。补充cloud-wire部署版本证据引用前中断的两组浏览器运行仅作过程日志保留在本机维护备份，没有计入本次最终结果；引用补齐后重新执行了所有最终门禁。

本机最终逐模块报告为 test-results/architecture/modules.md 和 modules.json，独立摘要为 test-results/na-review-completion.json，原清单一致性为 na-review-integrity.json。版本化[原129条完整清单](module-na-review.md)逐条列出原因、源码及职责委托；当前唯一判据仍为 module-acceptance.json。只维护Chromium与当前格式，没有修改业务实现或协议，没有提交、推送、部署或操作真实账户/个人数据。

文档同步后治理、模块/能力目录、知识链接和git diff --check再次通过。已核对完整命令行并关闭本轮3075测试服务，随后确认监听端口关闭。

## final-residuals-20261217

按[ADR-0285](../ADR-0285-CURRENT-CONTRACTS-INPUT-AND-STARTUP.md)关闭四项明确遗留。旧取色类型、标题专用指令/查询/能力/信号、legacyTargets及旧文件名删除；现有领域测试迁至统一当前协议，原187个kernel-contract用例数量保留，旧迁移用例改为退役格式拒绝及不删除原记录验证。工作区动作不再保留两个兼容执行名，旧名称拒绝，规范名称与停用保护照常验证。静态门禁与运行时拒绝测试补齐，普通test/CI执行。

长文本增加可失效DOM坐标索引、原生纯文本span复用和末段解析上下文复用，不缩短窗口、不改变格式/统计语义。当前计数与完整投影的随机编辑、代码块、表格、Unicode、长行对照通过；浏览器段落/选区等价场景补充原生变更前即时读取与释放后重建。14会话测试保留5秒，书库与默认画布首次挂载分离；插件视图按需加载，命令/能力仍启动就绪；开发入口显式预打包唯一插件组合，避免每页数百源模块请求。首次进入画布后保留视图实例，返回书库不丢草稿。

本轮前999个现存未提交文件与成品已按SHA-256备份到本机local-data/maintenance/final-residuals-20261217，未重置既有改动。前一轮9077340摘要不计入本轮最终通过。

当前 **69/69模块、574个适用项、系统级10/10 PASS**；116项不适用保持原逐项职责理由，独立计数，没有把未完成或缺证据改为不适用。736个运行文件唯一归属。单元1709/1709、托管456/456、真实file://243/243、性能4/4全部通过，无跳过、重试或失败；另14-worker业务195/195。类型、lint、治理、目录、注册、生产与便携构建均通过。

| 本轮目标 | 实际改动及验收证据 | 结果 |
|---|---|---|
| 清掉旧类型、入口和兼容路径 | 统一取色器；工作区动作只保留规范执行名；技能只保留当前目录/自动化/导入，个人技能仅版本9、format=2；纠错绑定仅版本4，旧三词库迁移和删节点路径删除。当前角色编辑、技能附件和权限仍通过原功能测试 | PASS |
| 补齐清理门禁 | 普通架构检查执行AST扫描；3项清理测试含每个退役名称重注入、旧入口和1–8旧个人格式拒绝且不改文档/历史；六份真实清理前源码共64处违规被拒绝；最终CLI在证据过期时返回1 | PASS |
| 长文本性能与完整性 | DOM坐标索引、纯文本span复用、末段解析检查点；托管与file://两档输入预算全部通过，逐字符读回不变；真实WritingArea导航/重绘竞态在原实现稳定失败、修复后全套通过；三轮同机旧/新成品对照见下表 | PASS |
| 14并发书库启动 | 本地启动不再等待云端健康；内核用实际持久化加载事实区分首次空书库和已有会话，外壳据此控制初次画布挂载；开发服务强制重建依赖，保证浏览器取得当前源码。保留原5秒要求，服务重启后无页面预热运行原65项业务流程×3轮，14 workers共195/195通过；独立14会话预算场景通过 | PASS |

| 原文UTF-16单元 | 旧同步中位ms | 新同步中位ms | 旧下一帧中位ms | 新下一帧中位ms |
|---|---:|---:|---:|---:|
| 20000 | 2.6 | 1.2 | 8.4 | 8.0 |
| 262120 | 25.6 | 12.0 | 46.2 | 32.8 |

每个版本/档位三轮、每轮3次预热及12次正式采样，共36个正式样本；相同Chromium、帧对齐方法、成品顺序运行，每次全文读回和正式指令屏障。同步中位预算分别8/20ms，p95分别16/35ms，下一帧p95低于80ms。小档下一帧p95为9.9→10.3ms，没有宣称所有延迟分位均改善；指标不等同于所有机器的60Hz单帧保证或系统原生输入法认证。原2000节点、1600连线、2000万字符压力场景的断言和预算保持。

启动边界的最终修正还移除了本地就绪对云端健康请求的等待。原实现被受控阻塞请求用例稳定拒绝；新增3项单元验证待连接、连接失败、停用取消和重启隔离，新增1项托管场景在云状态始终未返回时进入本地画布、创建节点，释放响应后自动列书且保留本地节点。原内核仍完整等待本机存储及所需插件的初始化；外部健康通过现有connecting/offline状态独立更新。一次服务未监听及一次仅IPv4探测的测试准备记录不计入产品验收，最终以localhost TCP就绪后、无HTTP页面预热的运行记录为准。

首次挂载事实由SQLite和IndexedDB原有持久化场景共同核验：新内核restoredSessionAtStartup=false，实际加载保存快照后才为true。开发源码更新实测还验证默认外壳不挂载画布、暂时反转该事实后挂载、原字节恢复后再次不挂载，前后源码摘要一致；见final-residuals-dev-freshness.json。强制重建当前客户端依赖修复了热重启仍返回旧优化模块的问题，没有以旧服务的通过记录代替当前源码验收。

四套完整profile、195项并发补验及性能对照均绑定源码摘要 `e832ec6def9cfbb45498ee9963ba704bb96f0fa056d7f69888de4a6137f61fe9`，unchanged=true；类型、lint、test阶段及便携构建记录也与此摘要一致。生产构建在该冻结源码上完成，原日志保留。单HTML为3740176字节，SHA-256 `fbc8762bc7f6cc9b8e98c85be1cbcb266a9643340a0397ba2af6001fcf73b2aa`，与构建证据及SHA256SUMS独立一致。

实际失败过程保留：cold-fourteen-before-runtime-prebundle（190/195）、before-tsx-optimization（194/195）、before-shell-boundary（194/195，暴露选区竞态）、before-common-chunk-merge（194/195）；无效minSize及全src分组造成React循环的两次中断只保留过程日志，没有计入验收。首屏SSR边界警告通过只预打包激活后外壳消除；最终仅合并内核、协议和纯服务层的初始依赖，优化配置只归开发客户端。导航竞态的新确定性用例在修复前返回1，见final-residuals-navigation-before.log；修复后定向2/2及最终完整456/456通过。个人技能清退后的两处旧正向夹具改为当前版本9，同时保留1–8拒绝断言；没有放宽业务断言、更新截图、延长书库超时或缩减并发数。

2026-12-18完整托管首次452/455，三个离线场景揭示首次打开命令面板仍需下载延迟模块。恢复当前命令面板预先加载后原场景3/3通过，其他24份插件视图入口保持按需加载；三个原用例加入命令面板及组合的必需证据。后续全量重新通过456/456，不把定向或此前同源码过期结果算作最终通过。

便携版前轮240/243暴露三个原流程的就绪同步不足：导入会同时创建分类卡片，现精确等待各业务标题出现；新建第二节点后先等待两张正文卡片再触发分屏。业务结果和原断言保留，定向3/3后最终完整243/243；书库截图在本地就绪之外等待现有云健康提示稳定，未更新任何截图基线。这些改动都已纳入最终源码摘要。

本机完整日志使用final-residuals-前缀；最终14并发日志为final-residuals-critical-fourteen-accepted-final.log，195项独立记录为final-residuals-concurrency-evidence.json，量化对照为final-residuals-editor-accepted-comparison.json，独立核验为final-residuals-completion.json，源码保存比对为final-residuals-preservation.json。最终系统/逐模块报告仍在test-results/architecture。

本轮前999个现存未提交文件已按摘要归档并逐个核对；仅旧取色器文件按预期重命名，其他原有文件均存在，实际变更清单见保存比对。两份原Git干净的技能文件另从HEAD留档。当前范围无未完成、缺证据或清理遗留；只维护Chromium与当前格式。没有提交、推送、部署、操作真实账户或个人书籍。长期多设备容量、生产云迁移/灾备和系统原生输入法不属于本轮实测承诺。

最终文档同步后，治理检查及10项负例、30插件/191能力目录、49份知识文档/285份ADR/1项当前项目技能检查、git diff --check均再次通过。原129条复核行与本轮前记录逐行一致，690项适用性和不适用理由全部保持；最终独立核验再次通过。已核对PID及完整命令行后关闭本轮3076专用测试服务，localhost连接被拒绝，证明端口已关闭；见本机final-residuals-test-service-closed.json。工作树继续保持未提交、未推送、未部署。

## code-cleanup-20261218

按[ADR-0286](../ADR-0286-CURRENT-SOURCE-CLEANUP.md)再次复核实际源码并清理。已删除旧选择数组读取、选择/排列兼容字段、助手旧检查配置及其归档/复制路径；删除三份重复命令入口和八份旧评估脚本。合并画布图层滚轮转发、工作区节点参数映射、助手位置投影、搜索任务失败和索引失效处理；清掉旧外壳布局及被覆盖声明，并归还编辑器/插件列表样式职责。清理门禁扩大至src/app/cloud/scripts，拒绝退役字段声明、生产、访问和脚本入口。

本轮前1028个现存未提交文件已按SHA-256保存；原先已缺失49条路径单独记录，未重置原改动。八份退役评估脚本只保留本机原字节备份，历史ADR与报告保留追溯。当前检查没有新增不适用；690项适用性和理由与本轮前一致。

当前源码同摘要验收：**系统级10/10、69/69模块通过，574项适用判据全部通过、116项不适用单独计数**。30插件、19内核、20底层覆盖736个运行文件；690项适用性及理由未改动，原129条复核行保持。单元1710/1710、托管456/456、真实file://243/243、性能4/4完整通过，无失败、跳过或重试；冷启动14-worker、3轮原业务195/195另行通过。类型、lint、注册、生产与便携构建通过，注册核对191项能力、215个规范工作区动作。

| 核查项 | 实际清理和证据 | 最终状态 |
|---|---|---|
| 旧协议与读取路径 | 删除选择旧数组读取及无效拖动标志、排列direction兼容、助手qualityGate/legacyCheck的归档/复制/迟后拦截，以及旧执行/账本/混合连线展示字段。选择/排列与助手配置在准入时拒绝退役字段，不改文档或历史；当前选择和排列继续通过 | PASS |
| 旧入口与职责越界 | 删除助手模型设置转发命令、provider视图和裸字符串视图参数。设置动作与快捷键归ai-provider，直调aiProvider.open@1；自然语言目录同步真实所有者，验证状态不变与停用释放 | PASS |
| 冗余脚本 | 删除3个重复启动/部署脚本和8份仍依赖旧协议的历史评估脚本；原字节归档，历史ADR标明退役，当前验证命令保留 | PASS |
| 重复实现 | 合并图层滚轮转发、节点参数映射、实时位置投影、搜索失败报告及索引失效处理五组公共语义；仍由现有所有者负责 | PASS |
| 旧样式与样式越界 | 删除旧网格布局和被覆盖的按钮声明；编辑器标题和插件列表规则归各自文件，格式条移除冗余基础声明；导入次序与截图基线不改 | PASS |
| 持续清理检查 | AST覆盖766份src/app/cloud/scripts代码；逐个拒绝退役名称、字段声明/生产/访问及旧脚本。8份真实旧脚本和9份原源码被拒绝，原package中的3个旧入口也被拒绝 | PASS |

函数体扫描人工复核9组候选，5组合并，4组保留理由见[ADR-0286](../ADR-0286-CURRENT-SOURCE-CLEANUP.md)：独立部署的短解码器、独立表单提交闭包、独立暂存事务读块和独立面板的指令错误展示。未检出80-token以上的相同函数体；静态引用检查中的框架路由、元数据及动态Hosted入口均有实际调用。保留项属于当前部署或状态边界，不是未完成清理，也未转成目标不适用。

当前源码摘要为`c7ca2f1bb6cf2fb83eb839fb345f9e6589f6a335968a982e9e7c10abf635f934`。四套完整profile和195项并发记录均unchanged=true，各阶段与成品绑定同摘要。单HTML 3737271字节，SHA-256 `d48a80d628d7ab645a425359c4e2968f35a970994c636136391724de1cd03221`，与构建记录及SHA256SUMS独立一致。原2000节点、1600连线、2000万字符场景及2万/262120单元输入预算、独立14会话5秒启动场景均保持。前一轮长文本对照留在历史记录，不作为本轮重新测量的数值。

中间源码9ab4bb7已通过1710单元、456托管及195并发；为继续删除旧运行展示，主动停止中间便携回归，未计为最终通过。全部最终套件均在最后源码上重跑。

本轮前1028份现存未提交文件已按摘要保存，原已缺失49条路径另记。另9份本轮前Git干净的受影响文件按HEAD原字节留档；保护核验只允许8份确认退役脚本缺失，其余原文件存在。明细见code-cleanup-preservation.json。未重置其他改动、操作个人书籍、调用付费模型、提交、推送或部署。

当前范围未发现需继续整改的旧入口、无用兼容路径或职责越界。仅维护Chromium和当前格式。代码清理结论不等于Git工作树无改动，也不表示任意语义重复绝对为零；4组保留的短闭包已逐项记录理由。真实账户部署、生产云迁移/灾备、多设备长期运行及系统原生输入法认证仍不由本机回归代证。

完整日志使用code-cleanup-前缀；独立核验为test-results/code-cleanup-completion.json，负例原源码为code-cleanup-negative-original.json，并发独立记录为code-cleanup-concurrency-evidence.json；最终系统和模块报告仍在test-results/architecture。

最终文档同步后，治理检查与10项负例、30插件/191能力目录、49份知识文档/286份ADR/1项当前项目技能检查及git diff --check再次通过。同源码系统10/10、模块69/69与独立核验一致，原129条复核行及690项分类理由保持。已核验PID和完整命令行后关闭本轮3077专用测试服务，localhost连接被拒绝；见code-cleanup-test-service-closed.json。工作树未提交、推送或部署。

## similarity-cleanup-20261218

按[ADR-0287](../ADR-0287-SCOPED-SIMILARITY-REDUCTION.md)逐项复核原四组相似实现。合并表单提交、暂存分块读取、类型化UI指令转发；各调用方状态和事务Map保持独立。一组4行Base64解码因独立部署及源码资产分发约束保留。新增两项隔离与参数契约测试，原业务测试和预算不改。当前运行文件737个，各模块分类和不适用理由未变。

清理前1739个现存Git及未跟踪文件已按SHA-256备份，原已缺失57条路径另记；没有删除任何原有文件。源码保存在本机忽略目录local-data/maintenance/similarity-cleanup-20261218/before。

当前同源码实测：**系统级10/10、69/69模块通过，574项适用全部通过、116项不适用单独计数**。30插件、19内核、20底层覆盖737个运行文件；原690项分类理由和129条复核行保持。单元1712/1712、托管456/456、真实file://243/243、性能4/4完整通过，无失败、跳过或重试；另冷启动14-worker、3轮原业务195/195通过。类型、lint、注册及生产/便携构建通过；能力191项、规范工作区动作215项。

| 四组相似代码 | 具体位置与当前实现 | 复核结论 |
|---|---|---|
| Base64解码 | [控制面crypto.ts](../../src/server/cloud/crypto.ts)第93行、[数据Worker](../../cloud/data-worker/worker.js)第233行的base64UrlBytes | 保留4行；独立交付。技术上能共享，但需新增公共模块、Worker源码资产和provision上传登记，增加跨部署分发约束；不为4行扩大边界 |
| 表单提交状态 | [模型表单](../../src/plugins/ai-provider/AIProviderPanel.tsx)第76行、[语义表单](../../src/plugins/ai-provider/SemanticProviderSettings.tsx)第93行，共用[form-operation.ts](../../src/plugins/ai-provider/form-operation.ts)第8行 | 已合并。每个调用方传入自身setError/setBusy/setMessage和refresh，没有共享状态；原来的状态独立理由不要求复制实现 |
| 暂存分块读取 | [content-storage.ts](../../src/plugins/text-node/content-storage.ts)第105行工厂，替换第182行、移动第231行调用 | 已合并。每次操作仍创建自己的Map，工厂捕获该Map引用，只读本次暂存值；读取、计划和提交边界不变 |
| 面板指令转发 | [窗口](../../src/plugins/ai-assistant/AIAssistantWindowActions.tsx)第22行、[记忆面板](../../src/plugins/ai-assistant/AIMemoryViews.tsx)第65行，共用[runtime-hooks.ts](../../src/ui/runtime-hooks.ts)第14行 | 已合并。每个调用方传入自身client/onError，按命令键推导参数；移除窗口已无调用方的错误格式化函数 |

相同函数体扫描保持原35-token阈值，四组降至一组；没有改变阈值或将未完成项改为不适用。唯一保留组的两个完整源文件与清理前字节一致。新表单并行成功/失败/刷新失败测试和面板参数/错误通道/重试测试通过；编译负例确认共享转发器仍拒绝退役的裸字符串视图载荷。正文、格式、范围移动、撤销及保存由原完整行为用例验证，原大文本与画布预算保持。

源码摘要`88c2ad8fd96124d4ac7ea2401a8eb90843534cc4c55371fad63e290fcc5bc3f1`；四套完整profile与195项并发补验均unchanged=true。最终单HTML 3737246字节，SHA-256 `7118e513511b6745ac3128fffdc3b5676dd975f1afb7bee0d430a2737d02f7ed`，与构建证据及SHA256SUMS独立一致。公开指令、权限、文件格式和部署边界没有改变；只维护Chromium与当前版本，未新增旧版本兼容。

中间源码A7通过1712单元、456托管和195并发后，差异检查发现移除旧函数留下的一处末尾空行。修正后重新执行全部最终套件，不沿用中间通过记录；最终托管8 workers、便携4 workers，性能1 worker，并发补验仍为14 workers×3轮，预算、断言和重试设置保持。

本轮前1739个现存Git/未跟踪文件已按SHA-256保存；原先已缺失57条路径单独记录。本轮没有删除原有文件，保留核验missing=0；源码保存明细见similarity-cleanup-preservation.json。未重置其他改动、操作个人书籍、调用付费模型、提交、推送或部署。

当前四组复核全部闭环：三组完成合并，一组因独立部署和分发成本保留，不作为待完成项。原四组全部保留的判断已由[ADR-0287](../ADR-0287-SCOPED-SIMILARITY-REDUCTION.md)部分替代。每个窗口、表单和事务继续保持独立状态；后续按实际职责补验证，不强求不同语义共用通用框架。

本机完整日志使用similarity-cleanup-前缀；独立核验为test-results/similarity-cleanup-completion.json，函数体扫描为similarity-cleanup-duplicates.json，并发补验为similarity-cleanup-concurrency-evidence.json；最终系统与逐模块报告仍在test-results/architecture。

最终文档同步后，治理与10项负例、30插件/191能力目录、49份知识文档/287份ADR/1项当前工程技能检查及git diff --check再次通过。独立核验确认1739个原有现存文件缺失为0，737个运行文件唯一归属，原129条复核行及690项分类理由保持。已核对PID和完整命令行后关闭本轮3078专用测试服务，localhost连接被拒绝，见similarity-cleanup-test-service-closed.json。当前工作树未提交、推送或部署。

## daily-gates-20261218

负责人明确授权按[ADR-0288](../ADR-0288-DAILY-ARCHITECTURE-GATES.md)固化日常开发与自动门禁。新增变更影响清单、唯一完整流水线、正式相同函数体检查及精确例外；现有适用项相对Git基线不能降为N/A，完整profile任一用例失败或跳过均阻止报达标。日常入口为[增量开发流程](../../.agents/workflows/develop-echo-8.md)，不逐功能人工重审全库。

本轮前1742个现存文件已按SHA-256保存，原已缺失57条路径单独记录；没有重置既有修改。当前HEAD基线早于矩阵接入，影响清单如实标明没有历史矩阵及无法追溯归属的旧删除路径；当前新增源码仍强制有归属，N/A比较有独立正反例。

当前统一流水线实际完成11/11阶段，源码始终未变；**系统级10/10、69/69模块通过，574项适用通过、116项不适用单独计数**。30插件、19内核、20底层覆盖737个运行文件；原690项分类理由及129条复核行保持。1718项单元、456项托管、243项真实file://、4项性能完整通过，未以失败、跳过或重试报通过；类型、lint、生产/便携构建和注册检查通过，191项能力、215个规范动作保持。

| 日常保护 | 实现及验收 |
|---|---|
| 本次功能定位 | architecture:impact按Git基线定位当前源码唯一所有者、消费者及十项目标命名证据，含新增/删除/测试路径；静态、重导出、动态和类型引用有负例。报告只导航，不代表已通过 |
| 唯一完整检查串 | verification.json维护11步，verify:current无shell顺序执行并记录workflow.json；verify保留依赖审计后调用同一入口，CI不另抄清单。漏性能/便携/最终报告、可选CI或缺历史checkout均被拒绝 |
| 模块职责和N/A | 新文件/插件必须唯一归属并有判据；新增UI/持久化职责按manifest撤销对应N/A；相对已有Git矩阵将适用项降为N/A的负例逐项拒绝 |
| 清理与复用 | 普通test:architecture扫描退役名称/字段和旧脚本；相同函数体检查从本机脚本进入正式门禁。唯一部署例外绑定精确函数、路径、摘要、理由和ADR，第三份复制、内容变化或过期例外失败 |
| 完整实测和成品 | 非引用用例失败/跳过也阻止完整profile达标；类型、lint、单元、托管、性能、构建和便携必须同源码，成品SHA核对；流水线期间源码变化即终止 |
| 日常执行约束 | AGENTS、开发/验收工作流及任务模板接到同一机制；只人工审查本次行为和影响范围，自动全量检查继续执行，不逐功能人工重审全库 |

本轮直接执行新pnpm run verify:current入口完成全部11步，而非手工拼装命令后声明流水线通过。依赖审计另行实际执行，未发现已知漏洞，生产依赖列表与本轮前一致。第一次实跑在test阶段遇到Python自测仍固定旧7步清单，流水线确实停止且后续阶段未执行；更新自测保留原检查并加入4项新检查后，从头执行最终完整流水线，原失败记录保留。完整托管一轮455/456，轨迹证明文字框边缘拖动测试在40%缩放投影前读到100%坐标；加入实际世界缩放就绪断言和已有帧屏障后，原场景连续3/3通过。原拖动、持续平移及释放停止断言、预算不变，产品代码未改。后续再次从头运行完整统一流水线，旧失败与轨迹保留。缺证据时实际最终报告退出1，也保留反例。

当前源码摘要`74bce0a6bb4e7f952badce44302e630d79b84f41e9bd2b26c63f80b161a3bce3`，workflow.json、四套完整profile、各阶段和便携成品证据一致且unchanged=true。单HTML 3737246字节，SHA-256 `7118e513511b6745ac3128fffdc3b5676dd975f1afb7bee0d430a2737d02f7ed`，与构建证据及SHA256SUMS独立一致。原2万/262120单元输入预算、2000节点/1600连线/2000万字符场景及14独立会话5秒启动要求均通过。

本次Git比较基线缺少历史矩阵（项目现有未提交变更尚未形成新提交）。影响报告明确标记previousMatrixAvailable=false，并列2条无法追溯归属的历史删除路径；它们没有当前运行文件，不伪称已检查其历史分类。当前全部737个文件的唯一归属照常强制，有历史矩阵时N/A降级检查自动生效；新增无归属源码始终失败。相同源码完整报告不是这一Git历史限制的替代声明。

本机已验证CI调用统一入口、漏项/可选步骤被负例拒绝，未远程运行GitHub CI，也未配置远程分支保护；需要分支保护时由仓库平台将本工作流的architecture-and-ui状态检查设为必需。本轮没有提交、推送、部署、操作真实账户或个人资料。只维护Chromium和当前版本，当前新增门禁无未完成或缺证据项；自动门禁不代替对新增业务行为的定向断言。

本轮前1742个现存文件已逐个保存核对，缺失为0；原已缺失57条路径单独记录，未重置既有修改。独立结果为test-results/daily-gates-completion.json，保存比对为daily-gates-preservation.json；正式流水线、影响清单及系统/模块证据在test-results/architecture，详细日志使用daily-gates-前缀。

最终文档同步后，治理及10项负例、30插件/191能力目录、49份知识文档/288份ADR/1项当前工程技能检查和git diff --check再次通过。独立核验确认完整流水线11/11阶段、系统10/10、模块69/69与当前源码及成品摘要一致，1742份原有现存文件缺失为0，原129条复核行和690项分类理由保持。已核对PID及完整命令行后关闭本轮3079专用测试服务，localhost连接被拒绝；见daily-gates-test-service-closed.json。未提交、推送、部署或执行远程CI。

当前发布收尾（ADR-0289）：1d1de1e远程PR的账户偏好回滚用例在故障注入前准备九个手动恢复点时只完成八个。夹具改为每次点击后确认恢复目录实际增加，再进行下一次操作；原九项前置条件、写入失败及回滚/重载断言、总时限、零重试均保持，产品实现未改。定向连续六次通过。该结果只验证夹具修正，最终仍以冻结源码后的完整11阶段、精确提交远程CI及发布验收附件为准；分支保护、生产切换和旧控制库删除必须有实际读回证据。

55ef6c5本机11阶段完整通过，远程push的协作卡颜色测试被拒绝：连续RGB输入后得到#12ffff而非#123456。已保存原trace、截图及摘要；数值输入进入React标准onChange受控更新，快速输入后立即确认的测试改用原生值setter触发真实变化检测，保留连续fill、取消/提交/持久化检查，不加入逐通道等待。低速CPU和同任务原生事件对照未复现旧失败，仅作诊断，不冒充最终远程验收。冻结修正后必须重新完整验证。

a8c091a的Linux失败为启动SVG的React树位置标识在SSR/水合时不一致，亮度行为断言均通过，零控制台错误断言正确阻止发布。唯一启动画面向共享动画组件提供稳定实例标识，其他图标保留useId。启动保护用例增加真实服务端标识和重试水合零错误检查；原亮度断言不改，不屏蔽警告。生成便携成品后与修正一起冻结，再执行完整门禁。

启动SVG修正的三类定向场景各重复六次，服务返回200后执行18/18通过。首次检查早于专用服务监听，18项均连接被拒绝，失败日志保留，不计作产品验收；服务就绪后的完整新运行单独留证。
