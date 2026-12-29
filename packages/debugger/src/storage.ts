// What the page keeps in the browser: cookies, web storage, databases, caches and service workers.
import { type DebugStorage, LagballError, type RemoteValue, type StorageChange } from "@lagball/contracts";
import type { Wire } from "./protocol.ts";
import { describe } from "./values.ts";

const PAGE = 100;

type Worker = DebugStorage["workers"][number];

export function createStorage({ send, on }: Wire) {
  const registrations = new Map<string, string>();
  const versions = new Map<string, Worker & { registrationId: string }>();

  on("ServiceWorker.workerRegistrationUpdated", (e) => {
    for (const r of e.registrations) {
      if (r.isDeleted) registrations.delete(r.registrationId);
      else registrations.set(r.registrationId, r.scopeURL);
    }
  });
  on("ServiceWorker.workerVersionUpdated", (e) => {
    for (const v of e.versions) {
      if (v.status === "redundant") versions.delete(v.versionId);
      else {
        versions.set(v.versionId, {
          registrationId: v.registrationId,
          scope: registrations.get(v.registrationId) ?? "",
          script: v.scriptURL,
          status: v.status,
          running: v.runningStatus,
        });
      }
    }
  });

  async function place() {
    const { frameTree } = await send("Page.getFrameTree");
    const { id: frameId, url } = frameTree.frame;
    const { protocol, origin } = new URL(url);
    if (!/^https?:$/.test(protocol)) throw new LagballError("unsupported", "This page has no storage of its own");
    const { storageKey } = await send("Storage.getStorageKey", { frameId });
    return { url, origin, storageKey };
  }

  async function databases(storageKey: string): Promise<DebugStorage["databases"]> {
    const { databaseNames } = await send("IndexedDB.requestDatabaseNames", { storageKey });
    return Promise.all(
      databaseNames.map(async (databaseName) => {
        const { databaseWithObjectStores: db } = await send("IndexedDB.requestDatabase", { storageKey, databaseName });
        const stores = await Promise.all(
          db.objectStores.map(async ({ name }) => {
            const { entriesCount } = await send("IndexedDB.getMetadata", {
              storageKey,
              databaseName,
              objectStoreName: name,
            });
            return { name, records: entriesCount };
          }),
        );
        return { name: db.name, version: db.version, stores };
      }),
    );
  }

  const area = async (storageKey: string, isLocalStorage: boolean) =>
    (await send("DOMStorage.getDOMStorageItems", { storageId: { storageKey, isLocalStorage } })).entries.map(
      ([key = "", value = ""]): [string, string] => [key, value],
    );

  return {
    async all(): Promise<DebugStorage> {
      const { url, origin, storageKey } = await place();
      const [{ usage, quota }, { cookies }, local, session, stores, { caches }] = await Promise.all([
        send("Storage.getUsageAndQuota", { origin }),
        send("Network.getCookies", { urls: [url] }),
        area(storageKey, true),
        area(storageKey, false),
        databases(storageKey),
        send("CacheStorage.requestCacheNames", { storageKey }),
      ]);
      return {
        origin,
        usageBytes: usage,
        quotaBytes: quota,
        cookies: cookies.map((c) => ({
          name: c.name,
          value: c.value,
          domain: c.domain,
          path: c.path,
          expires: c.session ? null : c.expires * 1000,
          httpOnly: c.httpOnly,
          secure: c.secure,
          sameSite: c.sameSite ?? "",
          bytes: c.size,
        })),
        local,
        session,
        databases: stores,
        caches: caches.map((c) => ({ id: c.cacheId, name: c.cacheName })),
        workers: [...versions.values()]
          .filter((v) => v.scope.startsWith(`${origin}/`))
          .map(({ registrationId: _, ...worker }) => worker),
      };
    },
    async records(
      databaseName: string,
      objectStoreName: string,
      skipCount: number,
    ): Promise<{ records: { key: RemoteValue; value: RemoteValue }[]; more: boolean }> {
      const { storageKey } = await place();
      const { objectStoreDataEntries, hasMore } = await send("IndexedDB.requestData", {
        storageKey,
        databaseName,
        objectStoreName,
        skipCount,
        pageSize: PAGE,
      });
      return {
        records: objectStoreDataEntries.map((e) => ({ key: describe(e.primaryKey), value: describe(e.value) })),
        more: hasMore,
      };
    },
    async cached(cacheId: string, skipCount: number) {
      const { cacheDataEntries, returnCount } = await send("CacheStorage.requestEntries", {
        cacheId,
        skipCount,
        pageSize: PAGE,
      });
      return {
        entries: cacheDataEntries.map((e) => ({
          url: e.requestURL,
          method: e.requestMethod,
          status: e.responseStatus,
        })),
        total: returnCount,
      };
    },
    async change(change: StorageChange): Promise<void> {
      const { origin, storageKey } = await place();
      const store = (kind: "local" | "session") => ({ storageKey, isLocalStorage: kind === "local" });
      switch (change.action) {
        case "set-item": {
          const { key, value } = change;
          await send("DOMStorage.setDOMStorageItem", { storageId: store(change.area), key, value });
          return;
        }
        case "remove-item":
          await send("DOMStorage.removeDOMStorageItem", { storageId: store(change.area), key: change.key });
          return;
        case "delete-cookie":
          await send("Network.deleteCookies", { name: change.name, domain: change.domain, path: change.path });
          return;
        case "clear-store":
          await send("IndexedDB.clearObjectStore", {
            storageKey,
            databaseName: change.database,
            objectStoreName: change.store,
          });
          return;
        case "delete-database":
          await send("IndexedDB.deleteDatabase", { storageKey, databaseName: change.database });
          return;
        case "delete-cache":
          await send("CacheStorage.deleteCache", { cacheId: change.cacheId });
          return;
        case "update-worker":
          await send("ServiceWorker.updateRegistration", { scopeURL: change.scope });
          return;
        case "activate-worker":
          await send("ServiceWorker.skipWaiting", { scopeURL: change.scope });
          return;
        case "unregister-worker":
          await send("ServiceWorker.unregister", { scopeURL: change.scope });
          return;
        case "clear-all":
          await send("Storage.clearDataForOrigin", { origin, storageTypes: "all" });
          // The browser does not count session storage as data of the origin.
          await send("DOMStorage.clear", { storageId: store("session") });
      }
    },
  };
}
