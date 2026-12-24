import { useCallback, useRef, useState } from "react";

export interface Command {
  execute(): void;
  undo(): void;
  description: string;
}

const MAX_HISTORY = 50;

export function useHistory() {
  const undoStack = useRef<Command[]>([]);
  const redoStack = useRef<Command[]>([]);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  const updateState = useCallback(() => {
    setCanUndo(undoStack.current.length > 0);
    setCanRedo(redoStack.current.length > 0);
  }, []);

  const record = useCallback(
    (command: Command) => {
      undoStack.current.push(command);

      if (undoStack.current.length > MAX_HISTORY) {
        undoStack.current.shift();
      }

      redoStack.current = [];
      updateState();
    },
    [updateState]
  );

  const execute = useCallback(
    (command: Command) => {
      command.execute();
      record(command);
    },
    [record]
  );

  const undo = useCallback(() => {
    const command = undoStack.current.pop();
    if (!command) return;

    command.undo();
    redoStack.current.push(command);
    updateState();
  }, [updateState]);

  const redo = useCallback(() => {
    const command = redoStack.current.pop();
    if (!command) return;

    command.execute();
    undoStack.current.push(command);
    updateState();
  }, [updateState]);

  const clear = useCallback(() => {
    undoStack.current = [];
    redoStack.current = [];
    updateState();
  }, [updateState]);

  return { execute, record, undo, redo, canUndo, canRedo, clear };
}
