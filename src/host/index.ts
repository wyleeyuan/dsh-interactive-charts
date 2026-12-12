import { CHART_GUIDANCE } from './prompt.js';

export const name = 'dsh-interactive-charts';

/** 等宿主的系统提示词服务就位后再执行 `apply`。 */
export const inject = ['systemPrompt'];

/** 分段名带包名前缀,避免与宿主内置的 `tool:` / `ui:` / `plan:` 等分段撞名(撞名会让插件激活失败)。 */
export const PROMPT_SECTION_NAME = 'plugin:dsh-interactive-charts:guidance';

/**
 * 分段排序位置。宿主内置分段的顺序表在 5000(TOOLS_SDK)与 9000(DELIVERABLE_FILE_REFERENCES)
 * 之间为空,且文档允许外部贡献使用任意有限值;取 8000 不会与内置分段相同。
 */
export const PROMPT_SECTION_ORDER = 8000;

/** `ctx.systemPrompt.section()` 接受的分段定义(对照 dsh 0.2.2-rc.5 的 `PromptSection`)。 */
export interface PromptSection {
  readonly name: string;
  readonly order: number;
  readonly text: string;
  readonly interpolate?: boolean;
}

/** 本插件用到的宿主上下文的最小结构(仓库不依赖 cordis,故在此就地声明)。 */
export interface HostContext {
  readonly systemPrompt?: {
    section(section: PromptSection): () => void;
  };
}

/**
 * 向模型的系统提示词注册 `chart` 代码块的使用说明。
 *
 * - `interpolate: false`:提示词里是 JSON,而宿主的插值只认连续的 `{{` 且没有转义语法。
 * - `section()` 的返回值是宿主管理的清理函数,插件卸载时自动执行,无需再包一层 `ctx.effect`。
 * - `ctx` 或 `systemPrompt` 缺失时直接返回,保持无参调用安全。
 */
export function apply(ctx?: HostContext): void {
  if (!ctx?.systemPrompt || typeof ctx.systemPrompt.section !== 'function') return;
  ctx.systemPrompt.section({
    name: PROMPT_SECTION_NAME,
    order: PROMPT_SECTION_ORDER,
    text: CHART_GUIDANCE,
    interpolate: false,
  });
}
