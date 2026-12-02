// 语言中立的带码错误：底层（store / 同步引擎 / 备份加密）只抛稳定错误码，
// 文案由展示层按码翻译（桌面与手机共用 i18n 的 errors.* 词条）。message 即码本身，便于日志与断言。
export class CodedError extends Error {
  constructor(code, details) {
    super(code)
    this.name = 'CodedError'
    this.code = code
    if (details !== undefined) this.details = details
  }
}

export function codedError(code, details) {
  return new CodedError(code, details)
}
