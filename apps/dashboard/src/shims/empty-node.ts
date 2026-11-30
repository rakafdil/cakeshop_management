const noop: any = function noop() {};
noop.prototype = {};

function inherits(ctor: any, superCtor: any) {
  if (superCtor && superCtor.prototype) {
    ctor.super_ = superCtor;
    Object.setPrototypeOf(ctor.prototype, superCtor.prototype);
  }
}

const handler: ProxyHandler<any> = {
  get(_target, prop) {
    if (prop === "__esModule") return true;
    if (prop === "default") return proxy;
    if (prop === "then") return undefined;
    if (prop === "inherits") return inherits;
    if (prop === "promisify") return (fn: any) => fn;
    if (prop === "deprecate") return (fn: any) => fn;
    if (prop === "inspect") return (v: any) => String(v);
    if (prop === "format") return (...args: any[]) => args.join(" ");
    if (prop === "debuglog") return () => noop;
    if (prop === "types") return proxy;
    return proxy;
  },
  apply() {
    return proxy;
  },
  construct() {
    return Object.create(proxy);
  },
};

const proxy: any = new Proxy(noop, handler);

export default proxy;
export { inherits };
export const Agent = proxy;
export const ClientRequest = proxy;
export const IncomingMessage = proxy;
export const ServerResponse = proxy;
export const METHODS: string[] = [];
export const STATUS_CODES: Record<string, string> = {};
export const createServer = noop;
export const get = noop;
export const request = noop;
export const globalAgent = proxy;
export const connect = noop;
export const createConnection = noop;
export const createSecureContext = noop;
export const constants = {};
export const Http2ServerRequest = proxy;
export const Http2ServerResponse = proxy;
export const connectHTTP2 = noop;
export const createServerHTTP2 = noop;
export const Buffer = proxy;
export const EventEmitter = proxy;
export const Readable = proxy;
export const Writable = proxy;
export const Duplex = proxy;
export const Transform = proxy;
export const PassThrough = proxy;
export const Stream = proxy;
export const pipeline = noop;
export const finished = noop;
export const resolve = (...args: string[]) => args.filter(Boolean).join("/");
export const setImmediate = (globalThis as any).setImmediate ?? ((fn: any, ...a: any[]) => setTimeout(fn, 0, ...a));
export const domainToASCII = (s: string) => s;
export const promisify = (fn: any) => fn;
export const deprecate = (fn: any) => fn;
export const inspect = (v: any) => String(v);
export const format = (...args: any[]) => args.join(" ");
export const debuglog = () => noop;
export const types = proxy;
export const randomUUID = () =>
  globalThis.crypto?.randomUUID?.() ??
  "00000000-0000-4000-8000-000000000000";
export const randomBytes = (size: number) => new Uint8Array(size);
export const createHash = () => proxy;
export const createHmac = () => proxy;
export const webcrypto = globalThis.crypto;
