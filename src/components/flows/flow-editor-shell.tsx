"use client";

import { ConversationStudio } from "./conversation-studio";
import { FlowEditorProvider } from "./flow-editor-state";
import { EditorHeader } from "./header";
import { ValidationPanel } from "./validation-panel";
import type { FlowRow, FlowNodeRow } from "@/lib/flows/types";

interface Props {
  initialFlow: FlowRow;
  initialNodes: FlowNodeRow[];
}

export function FlowEditorShell({ initialFlow, initialNodes }: Props) {
  return (
    <FlowEditorProvider initialFlow={initialFlow} initialNodes={initialNodes}>
      <div className="flex h-full min-h-0 flex-col">
        <EditorHeader />

        {/* Conversation Studio — Three-panel editor (Steps | Configure | Preview) */}
        <div className="relative mx-6 mt-4 min-h-0 flex-1 overflow-hidden rounded-xl border border-border bg-white shadow-xs">
          <ConversationStudio />
        </div>

        {/* Validation / activation readiness bar */}
        <div className="px-6 pb-5 pt-3">
          <ValidationPanel />
        </div>
      </div>
    </FlowEditorProvider>
  );
}
