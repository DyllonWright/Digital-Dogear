// Minimal stand-in for the `obsidian` package so the Obsidian-free core (which
// only references App/TFile as types) bundles and runs under Node for tests.
export class App {}
export class TFile {}
