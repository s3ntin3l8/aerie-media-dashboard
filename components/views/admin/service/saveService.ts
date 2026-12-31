// Saving a service: the row, then its key, its forward-auth sign-in and who sees it.
import {
  clearServiceForwardAuth,
  mergeServiceForwardAuth,
  serviceExists,
  setServiceSecret,
  setVisibility,
  upsertService,
} from "@/app/(portal)/admin/actions";
import { forwardAuthInput, RESERVED_SERVICE_ID, serviceInput, serviceSlug, type ServiceForm } from "@/lib/admin/serviceForm";

export interface SaveRequest {
  /** The service being edited, or null for one that doesn't exist yet. */
  id: string | null;
  form: ServiceForm;
  vis: Record<string, boolean>;
  groups: { name: string }[];
  adminGroup: string;
}

/** `savedId` with an error: the service exists by now, but not all of it was saved. */
export type SaveResult = { id: string } | { error: string; savedId?: string };

export async function saveService({ id: existing, form, vis, groups, adminGroup }: SaveRequest): Promise<SaveResult> {
  const id = existing ?? serviceSlug(form.name);
  if (!id) return { error: "Enter a service name first" };
  let savedId = existing ?? undefined;
  try {
    if (!existing) {
      if (id === RESERVED_SERVICE_ID) return { error: `"${id}" can't be a service's name. Choose another one.` };
      if (await serviceExists(id)) return { error: `A service id "${id}" already exists` };
    }
    await upsertService(serviceInput(id, form));
    savedId = id;
    // Only write the key when one was typed (empty = keep).
    if (form.apiKey.trim()) await setServiceSecret(id, form.apiKey.trim());
    // A separate secret, so it coexists with the key. An empty password keeps the stored one.
    try {
      if (form.forwardAuthMethod === "remove") await clearServiceForwardAuth(id);
      else if (form.forwardAuthMethod) await mergeServiceForwardAuth(id, forwardAuthInput(form));
    } catch {
      return { error: "Invalid forward-auth config — check the token URL, client id and account fields", savedId };
    }
    // After the row exists (foreign key). The admin group is always on.
    for (const g of groups) await setVisibility(id, g.name, g.name === adminGroup ? true : Boolean(vis[g.name]));
  } catch {
    return { error: "That couldn't be saved. Try again.", savedId };
  }
  return { id };
}
