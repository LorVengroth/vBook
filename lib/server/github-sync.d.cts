export interface GitHubConfig {
  token: string;
  password: string;
  problemTreeKey?: string;
  owner: string;
  repo: string;
  branch: string;
}
export function envConfig(env?: NodeJS.ProcessEnv): GitHubConfig;
export function createGitHub(config: GitHubConfig): unknown;
export function handleAction(
  body: unknown,
  config: GitHubConfig,
  github: unknown,
): Promise<Record<string, unknown>>;
