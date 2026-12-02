import { describe, expect, it, vi } from 'vitest';
import type * as THREE from 'three';
import { ChatHeads } from '../src/render/chatheads';
import type { AssetLoader } from '../src/render/loader';

function fakeRenderer() {
  const state = { lost: false };
  const domElement = new EventTarget();
  const renderer = {
    domElement,
    getContext: () => ({ isContextLost: () => state.lost }),
  } as unknown as THREE.WebGLRenderer;
  return { renderer, state, domElement };
}

describe('chat-head portraits and WebGL context loss', () => {
  it('does not keep a portrait drawn while the context was lost', () => {
    const { renderer, state, domElement } = fakeRenderer();
    const heads = new ChatHeads(renderer, {} as AssetLoader);
    const draw = vi
      .spyOn(ChatHeads.prototype as unknown as { render: () => string }, 'render')
      .mockReturnValue('data:image/png;base64,AAAA');
    state.lost = true;
    heads.url('npc_x');
    heads.url('npc_x');
    expect(draw).toHaveBeenCalledTimes(2); // not cached while lost
    state.lost = false;
    domElement.dispatchEvent(new Event('webglcontextrestored'));
    heads.url('npc_x');
    heads.url('npc_x');
    expect(draw).toHaveBeenCalledTimes(3); // drawn again once, then cached
    draw.mockRestore();
  });

  it('forgets every portrait when the context comes back', () => {
    const { renderer, domElement } = fakeRenderer();
    const heads = new ChatHeads(renderer, {} as AssetLoader);
    const draw = vi
      .spyOn(ChatHeads.prototype as unknown as { render: () => string }, 'render')
      .mockReturnValue('data:image/png;base64,AAAA');
    heads.url('npc_x');
    domElement.dispatchEvent(new Event('webglcontextrestored'));
    heads.url('npc_x');
    expect(draw).toHaveBeenCalledTimes(2);
    draw.mockRestore();
  });
});
