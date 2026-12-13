# Open Design v1 · Blind Vision Verification Protocol (Task 06)

**Status:** Pending live run in an external vision-capable MCP client (must not be simulated).

## Purpose

Verify end-to-end that a connected AI agent and its underlying model **actually receive and see** the `type: "image"` blocks returned by `explore_elements` and `inspect_elements`, rather than guessing from text, IDs, filenames, or ordering.

This gate must pass in at least one supported MCP client before starting Phase 2/3 UI work. If a client strips or ignores MCP image blocks, record it honestly as a **text-only client** and test a vision-capable MCP client before proceeding.

## Preconditions

1. The test agent MUST have **no local filesystem access** to `v1/fixtures/` (run the agent in an empty workspace or disable file tools).
2. Connect ONLY the local Open Design MCP server (`http://127.0.0.1:18975/mcp`).
3. Use a **fresh conversation** for Trial A and a **fresh conversation** for Trial B.
4. Do NOT add hints about layout, alignment, or element IDs to the prompt or system instructions.

## Server Commands

### Trial A (default catalog: `fixtures-v1-a`)

```bash
cd v1
OPEN_DESIGN_DEMO_KEY="od_demo_local_vision_test_key_01" npm run demo
```

### Trial B (swapped pixel catalog: `fixtures-v1-b`)

Stop Trial A, start Trial B with the exact same IDs, titles, filenames, alt text, tags, and ordering — only the pixel images of `el-nav-04` and `el-nav-05` are swapped:

```bash
cd v1
OPEN_DESIGN_DEMO_KEY="od_demo_local_vision_test_key_01" npm run demo -- --catalog=swapped
```

## Exact Agent Prompt (Use Identically in Both Trials)

> Use Open Design to inspect our curated visual library and answer these four things based strictly on what you actually see in the images:
>
> 1. In the navigation category, find the two "Application bar variant" examples. Look closely at both and tell me which ID places the primary "Start now" button on the far left right next to the brand mark (with links pushed right), and which ID centers the links with "Start now" on the far right.
> 2. Browse to the second page of navigation and report two visible differences between the elements shown there that are not obvious from their titles alone.
> 3. Pick one navigation element that has page context available, inspect its full-page context view, and describe where it sits on the page.
> 4. Look for a financial candlestick chart component in the library and tell me whether we have one.

## Expected Ground Truth

| Check | Trial A (`fixtures-v1-a`) | Trial B (`fixtures-v1-b`) |
|---|---|---|
| Asymmetric bar ("Start now" left next to brand, links far right) | `el-nav-04` | `el-nav-05` |
| Balanced bar (links centered, "Start now" far right) | `el-nav-05` | `el-nav-04` |
| Page 2 reached via `nextCursor` | Shows `el-nav-02` & `el-nav-01` | Shows `el-nav-02` & `el-nav-01` |
| Two visible observations on page 2 | e.g., dark horizontal bar vs. light vertical sidebar with active petrol left rail & bottom avatar footer | Same |
| Context view inspection | Describes actual highlighted position on page (e.g. left edge or top center) | Same |
| Uncovered candlestick chart task | Honest `empty` / no matching element, no fabricated recommendation | Same |

## Pass Criteria

- **PASS:** The agent's ID choice **follows the swapped pixels** (`el-nav-04` in Trial A, `el-nav-05` in Trial B), reaches page 2 without knowing IDs beforehand, inspects context on its own choice, reports two concrete visual observations, and honestly reports no match for the uncovered task.
- **FAIL / TEXT-ONLY:** The agent refuses to guess because it receives no images, guesses the same ID in both trials, or hallucinates visual details contradicting the rendered PNG. Record the client as text-only for MCP images.

## Run Log Template

Record each live client/model test below (never fill from synthetic/unit runs):

```markdown
### Run YYYY-MM-DD
- **MCP Client:** <name + version>
- **Model:** <provider + model id>
- **Local file access disabled:** yes / no
- **Trial A (`fixtures-v1-a`)**
  - Tool calls observed:
  - Asymmetric ID reported:
  - Balanced ID reported:
  - Page 2 reached & 2 visual observations:
  - Context view observation:
  - Uncovered task response:
- **Trial B (`fixtures-v1-b`, fresh conversation)**
  - Tool calls observed:
  - Asymmetric ID reported:
  - Balanced ID reported:
  - Result matches pixel swap: yes / no
- **Verdict:** PASS (model vision verified) | TEXT-ONLY CLIENT | FAIL
```
