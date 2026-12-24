import { describe, it, expect, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useHistory } from "@/editor/hooks/useHistory";

describe("useHistory", () => {
  it("starts with empty history", () => {
    const { result } = renderHook(() => useHistory());
    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(false);
  });

  it("can execute and undo a command", () => {
    const { result } = renderHook(() => useHistory());
    const executeFn = vi.fn();
    const undoFn = vi.fn();

    act(() => {
      result.current.execute({
        execute: executeFn,
        undo: undoFn,
        description: "test command",
      });
    });

    expect(executeFn).toHaveBeenCalledOnce();
    expect(result.current.canUndo).toBe(true);
    expect(result.current.canRedo).toBe(false);

    act(() => {
      result.current.undo();
    });

    expect(undoFn).toHaveBeenCalledOnce();
    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(true);
  });

  it("can redo after undo", () => {
    const { result } = renderHook(() => useHistory());
    const executeFn = vi.fn();
    const undoFn = vi.fn();

    act(() => {
      result.current.execute({
        execute: executeFn,
        undo: undoFn,
        description: "test",
      });
    });

    act(() => {
      result.current.undo();
    });

    act(() => {
      result.current.redo();
    });

    expect(executeFn).toHaveBeenCalledTimes(2); // once on execute, once on redo
    expect(result.current.canUndo).toBe(true);
    expect(result.current.canRedo).toBe(false);
  });

  it("can record an already-applied command and redo it later", () => {
    const { result } = renderHook(() => useHistory());
    const executeFn = vi.fn();
    const undoFn = vi.fn();

    act(() => {
      result.current.record({
        execute: executeFn,
        undo: undoFn,
        description: "pre-applied",
      });
    });

    expect(executeFn).not.toHaveBeenCalled();
    expect(result.current.canUndo).toBe(true);

    act(() => {
      result.current.undo();
    });

    expect(undoFn).toHaveBeenCalledOnce();
    expect(result.current.canRedo).toBe(true);

    act(() => {
      result.current.redo();
    });

    expect(executeFn).toHaveBeenCalledOnce();
    expect(result.current.canUndo).toBe(true);
    expect(result.current.canRedo).toBe(false);
  });

  it("clears redo stack on new action", () => {
    const { result } = renderHook(() => useHistory());

    act(() => {
      result.current.execute({
        execute: vi.fn(),
        undo: vi.fn(),
        description: "cmd1",
      });
    });

    act(() => {
      result.current.undo();
    });
    expect(result.current.canRedo).toBe(true);

    act(() => {
      result.current.execute({
        execute: vi.fn(),
        undo: vi.fn(),
        description: "cmd2",
      });
    });

    expect(result.current.canRedo).toBe(false);
  });

  it("clear resets all history", () => {
    const { result } = renderHook(() => useHistory());

    act(() => {
      result.current.execute({
        execute: vi.fn(),
        undo: vi.fn(),
        description: "cmd",
      });
    });

    act(() => {
      result.current.clear();
    });

    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(false);
  });
});
