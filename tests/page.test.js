import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

class FakeNode {
  constructor() {
    this.children = [];
    this.listeners = {};
    this.attributes = {};
    this.dataset = {};
    this.value = "";
    this.type = "";
    this.text = "";
    this.checked = false;
    this.hidden = false;
    this.disabled = false;
    this.clientWidth = 600;
    this.style = { setProperty() {} };
    this.classList = { add() {}, remove() {}, toggle() {} };
  }

  append(...nodes) {
    this.children.push(...nodes);
  }

  prepend(...nodes) {
    this.children.unshift(...nodes);
  }

  appendChild(node) {
    this.append(node);
    return node;
  }

  replaceChildren(...nodes) {
    this.children = nodes;
  }

  set innerHTML(markup) {
    this.children = [];
    this.text = markup;
  }

  set textContent(text) {
    this.children = [];
    this.text = String(text);
  }

  get textContent() {
    return this.text + this.children.map((c) => c.textContent ?? c).join("");
  }

  get isEmpty() {
    return this.children.length === 0 && this.text === "";
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
  }

  getAttribute(name) {
    return this.attributes[name] ?? null;
  }

  removeAttribute(name) {
    delete this.attributes[name];
  }

  querySelectorAll() {
    return [];
  }

  getBoundingClientRect() {
    return { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 };
  }

  addEventListener(type, listener) {
    (this.listeners[type] ??= []).push(listener);
  }

  dispatch(type) {
    for (const listener of this.listeners[type] ?? []) listener({});
  }
}

const nodesById = new Map();
for (const [, id] of html.matchAll(/\sid="([^"]+)"/g)) {
  nodesById.set(id, new FakeNode());
}
const byId = (id) => nodesById.get(id) ?? null;

const tabs = [...nodesById.keys()]
  .filter((id) => id.startsWith("tab-"))
  .map((id) => {
    const tab = byId(id);
    tab.id = id;
    tab.setAttribute("aria-controls", id.replace("tab-", "panel-"));
    return tab;
  });

function type(id, value) {
  byId(id).value = value;
  byId(id).dispatch("input");
}

function assertDrawn(calculator) {
  for (const part of ["tl", "readout", "verdict"]) {
    assert.equal(byId(`${calculator}-${part}`).isEmpty, false, part);
  }
}

function assertCleared(calculator) {
  for (const part of ["tl", "readout", "verdict"]) {
    assert.equal(byId(`${calculator}-${part}`).isEmpty, true, part);
  }
}

before(async () => {
  globalThis.document = {
    cookie: "",
    getElementById: byId,
    querySelectorAll: (selector) => (selector === ".tab" ? tabs : []),
    createElement: () => new FakeNode(),
    createElementNS: () => new FakeNode(),
    createTextNode: (text) => text,
  };
  globalThis.window = { addEventListener() {} };
  const interval = mock.method(globalThis, "setInterval", () => 0);
  await import("../js/main.js");
  interval.mock.restore();
});

beforeEach(() => {
  type("current-resin", "40");
  type("current-companion", "100");
});

test("good values draw both calculators without errors", () => {
  assertDrawn("resin");
  assertDrawn("companion");
  assert.equal(byId("error").hidden, true);
  assert.equal(byId("companion-error").hidden, true);
});

test("a bad resin value clears resin and leaves Companionship drawn", () => {
  type("current-resin", "999");
  assert.equal(byId("error").hidden, false);
  assert.match(byId("error").textContent, /Current resin must be/);
  assertCleared("resin");
  assert.equal(byId("resin-legend").isEmpty, true);
  assert.equal(byId("companion-error").hidden, true);
  assertDrawn("companion");
});

test("a bad Companionship value clears it and leaves resin drawn", () => {
  type("current-companion", "-1");
  assert.equal(byId("companion-error").hidden, false);
  assertCleared("companion");
  assert.equal(byId("error").hidden, true);
  assertDrawn("resin");
});

test("both values bad shows both errors and recovers once fixed", () => {
  type("current-resin", "-1");
  type("current-companion", "999");
  assertCleared("resin");
  assertCleared("companion");
  assert.equal(byId("error").hidden, false);
  assert.equal(byId("companion-error").hidden, false);

  type("current-resin", "0");
  type("current-companion", "0");
  assertDrawn("resin");
  assertDrawn("companion");
  assert.equal(byId("error").hidden, true);
  assert.equal(byId("companion-error").hidden, true);
});
