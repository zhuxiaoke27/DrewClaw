import type { OpenClawConfig } from "../config/config.js";
import { getOrLoadBootstrapFiles } from "./bootstrap-cache.js";
import { applyBootstrapHookOverrides } from "./bootstrap-hooks.js";
import { resolveMemoryBootstrapSelection, type MemoryLoadStrategy } from "./memory-strategy.js";
import type { EmbeddedContextFile } from "./pi-embedded-helpers.js";
import {
  buildBootstrapContextFiles,
  resolveBootstrapMaxChars,
  resolveBootstrapTotalMaxChars,
} from "./pi-embedded-helpers.js";
import {
  filterBootstrapFilesForSession,
  loadWorkspaceDatedMemoryBootstrapFiles,
  listWorkspaceDatedMemoryFiles,
  loadWorkspaceBootstrapFiles,
  type WorkspaceBootstrapFile,
} from "./workspace.js";

export type BootstrapContextMode = "full" | "lightweight";
export type BootstrapContextRunKind = "default" | "heartbeat" | "cron";

function isPrimaryMemoryBootstrapFile(file: WorkspaceBootstrapFile): boolean {
  return file.kind === "memory-primary" || file.name === "MEMORY.md" || file.name === "memory.md";
}

async function applyMemoryStrategyToBootstrapFiles(params: {
  workspaceDir: string;
  files: WorkspaceBootstrapFile[];
  memoryStrategy?: MemoryLoadStrategy;
}): Promise<WorkspaceBootstrapFile[]> {
  if (!params.memoryStrategy) {
    return params.files;
  }

  const primaryMemoryFile = params.files.find((file) => isPrimaryMemoryBootstrapFile(file));
  const baseFiles = params.files.filter((file) => !isPrimaryMemoryBootstrapFile(file));
  const availableDatedFiles = await listWorkspaceDatedMemoryFiles(params.workspaceDir);
  const selection = resolveMemoryBootstrapSelection({
    strategy: params.memoryStrategy,
    primaryMemoryFile: primaryMemoryFile?.name,
    availableDatedFiles,
  });
  const selectedFiles: WorkspaceBootstrapFile[] = [];

  if (primaryMemoryFile && selection.files.includes(primaryMemoryFile.name)) {
    selectedFiles.push(primaryMemoryFile);
  }

  const selectedDatedRelPaths = selection.files.filter((file) => file !== primaryMemoryFile?.name);
  const datedFiles = await loadWorkspaceDatedMemoryBootstrapFiles(
    params.workspaceDir,
    selectedDatedRelPaths,
  );

  return [...baseFiles, ...selectedFiles, ...datedFiles];
}

export function makeBootstrapWarn(params: {
  sessionLabel: string;
  warn?: (message: string) => void;
}): ((message: string) => void) | undefined {
  if (!params.warn) {
    return undefined;
  }
  return (message: string) => params.warn?.(`${message} (sessionKey=${params.sessionLabel})`);
}

function sanitizeBootstrapFiles(
  files: WorkspaceBootstrapFile[],
  warn?: (message: string) => void,
): WorkspaceBootstrapFile[] {
  const sanitized: WorkspaceBootstrapFile[] = [];
  for (const file of files) {
    const pathValue = typeof file.path === "string" ? file.path.trim() : "";
    if (!pathValue) {
      warn?.(
        `skipping bootstrap file "${file.name}" — missing or invalid "path" field (hook may have used "filePath" instead)`,
      );
      continue;
    }
    sanitized.push({ ...file, path: pathValue });
  }
  return sanitized;
}

function applyContextModeFilter(params: {
  files: WorkspaceBootstrapFile[];
  contextMode?: BootstrapContextMode;
  runKind?: BootstrapContextRunKind;
}): WorkspaceBootstrapFile[] {
  const contextMode = params.contextMode ?? "full";
  const runKind = params.runKind ?? "default";
  if (contextMode !== "lightweight") {
    return params.files;
  }
  if (runKind === "heartbeat") {
    return params.files.filter((file) => file.name === "HEARTBEAT.md");
  }
  // cron/default lightweight mode keeps bootstrap context empty on purpose.
  return [];
}

export async function resolveBootstrapFilesForRun(params: {
  workspaceDir: string;
  config?: OpenClawConfig;
  sessionKey?: string;
  sessionId?: string;
  agentId?: string;
  warn?: (message: string) => void;
  contextMode?: BootstrapContextMode;
  runKind?: BootstrapContextRunKind;
  memoryStrategy?: MemoryLoadStrategy;
}): Promise<WorkspaceBootstrapFile[]> {
  const sessionKey = params.sessionKey ?? params.sessionId;
  const rawFiles = params.sessionKey
    ? await getOrLoadBootstrapFiles({
        workspaceDir: params.workspaceDir,
        sessionKey: params.sessionKey,
      })
    : await loadWorkspaceBootstrapFiles(params.workspaceDir);
  const memoryAdjustedFiles = await applyMemoryStrategyToBootstrapFiles({
    workspaceDir: params.workspaceDir,
    files: rawFiles,
    memoryStrategy: params.memoryStrategy,
  });
  const bootstrapFiles = applyContextModeFilter({
    files: filterBootstrapFilesForSession(memoryAdjustedFiles, sessionKey),
    contextMode: params.contextMode,
    runKind: params.runKind,
  });

  const updated = await applyBootstrapHookOverrides({
    files: bootstrapFiles,
    workspaceDir: params.workspaceDir,
    config: params.config,
    sessionKey: params.sessionKey,
    sessionId: params.sessionId,
    agentId: params.agentId,
  });
  return sanitizeBootstrapFiles(updated, params.warn);
}

export async function resolveBootstrapContextForRun(params: {
  workspaceDir: string;
  config?: OpenClawConfig;
  sessionKey?: string;
  sessionId?: string;
  agentId?: string;
  warn?: (message: string) => void;
  contextMode?: BootstrapContextMode;
  runKind?: BootstrapContextRunKind;
  memoryStrategy?: MemoryLoadStrategy;
}): Promise<{
  bootstrapFiles: WorkspaceBootstrapFile[];
  contextFiles: EmbeddedContextFile[];
}> {
  const bootstrapFiles = await resolveBootstrapFilesForRun(params);
  const contextFiles = buildBootstrapContextFiles(bootstrapFiles, {
    maxChars: resolveBootstrapMaxChars(params.config),
    totalMaxChars: resolveBootstrapTotalMaxChars(params.config),
    warn: params.warn,
  });
  return { bootstrapFiles, contextFiles };
}
