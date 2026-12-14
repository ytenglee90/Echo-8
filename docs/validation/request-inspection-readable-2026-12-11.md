# 发送内容按用途展示验证

日期：2026-12-11。模块：AI 助手插件的聊天请求查看弹窗。

## 行为

默认展示本轮原始要求、模型、正文字符数、消息与工具数量。系统规则、已加载技能、可用技能目录、参考资料、对话、工具调用与定义分别展示用途和体积。技能名称取自同一份请求的目录，常用工具显示中文用途；原始消息编号保留。规则和目录分别说明，避免把“可以选择”误读为“已经加载”。

复杂内容折叠后不挂载正文，文本每段最多8192字符，消息列表每批20项；模型参数和准确的脱敏请求原文均可展开。分组不参与请求构建，不改变发送量、权限、网络行为、公共协议、缓存及书籍格式。原有关闭、Esc、缓存清理和密钥脱敏通路保留。

## 已完成检查

- `pnpm run typecheck` 与 `pnpm run lint` 通过；最终源码的类型检查和定向 ESLint 再次通过。
- `pnpm run test`：1549项通过，0失败，注册与所有权检查通过。最终请求展示/原始缓存定向测试7项通过，包含原始用户要求在后续工具纠错后仍保留、Gemini正文、技能目录名称、原文与脱敏边界以及损坏JSON回退。
- 使用用户本轮贴出的请求进行只读解析：8条消息、14个工具、33项技能目录、1项已加载技能；原始用户要求45字符，分别归入对应分组。
- 最终 `pnpm run build:portable` 通过，重新生成 `artifacts/Echo-8.html` 和校验清单。
- 最终单HTML `file://` 定向浏览器检查2项通过：真实管理助手请求可展开技能与工具、原始请求逐段拼回后与实际网络正文完全相等、查看没有增加模型调用、390px窄屏无横向溢出、Esc关闭，以及原有暗色请求查看。所有模型响应均由测试接口拦截，没有实际付费模型调用。
- 已查看最终桌面与窄屏截图，默认界面突出本轮要求，长规则与工具参数默认收起。

最终HTML SHA256：`eef2f3564ff92a2d04dd1bc650aafec07dea4e7d168b851f1dd1068299a7fea9`。

## 未通过或受阻的完整回归

- `pnpm run test:portable`：225项通过、1项跳过、1项失败。失败是 `daily model quota has clear recovery guidance and opens connection settings without another request`：助手卡已显示配额耗尽，但打开协作经理对话后未找到“实际流程进度”区域。该场景不打开本次改动的请求弹窗，本次未扩大修改范围去改流程进度逻辑。跳过项是需要额外交付书籍夹具的 `delivery-book-acceptance`。
- 托管入口测试服务器启动失败，Cloudflare workerd返回 `internal error`，位置为 `workers/runner-worker/index.js` 的 `getWorkerEntryExportTypes`。沙箱外独立启动也出现相同错误；不能把托管浏览器回归记为通过。
- pnpm 11默认运行脚本前尝试重装已有依赖，因非交互环境中止。验证时仅设置进程级 `pnpm_config_verify_deps_before_run=false` 使用已有依赖，没有重装或删除依赖目录。固定版本Chromium已存在并用于实际浏览器检查。

详细日志与最终截图留在本地忽略目录 `local-data/request-inspection-validation/`，完整离线回归的错误上下文留在 `test-results/portable/`。没有部署到远端服务。
