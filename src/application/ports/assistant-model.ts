import type { Task, TaskCheckpoint, User } from "@/domain/models";
import type { AssistantTurn } from "./assistant-repository";
import type { AssistantAction } from "../assistant-action";

export interface AssistantModel {
  isAvailable(): boolean;
  generate(input: {
    actor: User;
    question: string;
    history: AssistantTurn[];
    tasks: Task[];
    checkpoints: TaskCheckpoint[];
    users: User[];
  }): Promise<{ answer: string; action: AssistantAction | null;
    taskIds?: string[];
    inputTokens: number | null; outputTokens: number | null }>;
}
