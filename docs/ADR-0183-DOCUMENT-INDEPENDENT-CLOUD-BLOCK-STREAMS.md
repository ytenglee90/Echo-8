# ADR-0183：云分块压缩流不依赖文档 Blob

状态：有效；补充 0081、0129。不改变云 API、块编码、文件格式或保存调度。

最终跨浏览器检查与 WebKit 独立三次复测均遇到页面重载时的 Blob 访问错误。错误栈定位到云编解码所有者 `cloud/data-worker/book-block.js` 的 encodeBlock；保存后的正文、头修订和重开内容断言已通过，但不能因此忽略页面错误。

压缩与解压直接从有界 Uint8Array 构造 Response 字节流，继续使用现有 gzip CompressionStream/DecompressionStream，不再通过文档 Blob 流创建内部对象地址。每个原始块仍最多 64 KiB，解压过程仍检查原长和上限；哈希、压缩选择阈值、UTF-8/gzip-base64 字段及格式 2/3 均不变。没有新增 URL、全局资源或持久状态。

兼容测试用独立 zlib 生成旧 gzip 块并交给当前解码器，同时让 zlib 解码当前生成的块，保留 Unicode 和字节哈希。浏览器继续检查暂挂云保存、手动保存加入、重载、正文完整性和零页面错误，不过滤访问错误或放宽断言。最终重复结果记录在本轮验证文档。
