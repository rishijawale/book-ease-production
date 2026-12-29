import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import type { SupabaseClient } from "@supabase/supabase-js";
import { LockKeyhole } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

type Account = {
  id: string;
  name: string | null;
  phone: string | null;
  email: string | null;
  role: "Admin" | "Artist";
  eligible: boolean;
  protected: boolean;
};

async function roles<T>(args: Record<string, unknown>) {
  const { data, error } = await (supabase as SupabaseClient).rpc("account_roles", args);
  if (error) throw new Error(error.message);
  return data as T;
}

export function AccountRoles({ actor, refresh }: { actor: string; refresh: () => Promise<void> }) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const list = useQuery({
    queryKey: ["account-roles", actor, search, page],
    queryFn: () =>
      roles<{ canManage: boolean; accounts: Account[] }>({
        search_text: search,
        page_number: page,
      }),
    retry: false,
  });
  const change = useMutation({
    mutationFn: (account: Account) =>
      roles<{ role: string }>({
        target_id: account.id,
        new_role: account.role === "Admin" ? "Artist" : "Admin",
      }),
    onSuccess: async (result) => {
      toast.success("Role changed to " + result.role);
      setPage(0);
      await refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  function requestChange(account: Account) {
    const promote = account.role === "Artist";
    const identity = account.email || account.id;
    const message = promote
      ? "Make " +
        identity +
        " an Admin? They will have platform-wide access to customer contacts, bookings, billing information and management controls. Only the protected admin can change roles."
      : "Return " +
        identity +
        " to Artist? They will lose admin access and return to their own studio.";
    if (window.confirm(message + "\n\nStudio data and subscriptions will stay unchanged."))
      change.mutate(account);
  }
  return (
    <>
      <section>
        <h2>Account access</h2>
        <p>
          Admins use the admin panel. Artists use their studio. Only the protected admin can change
          roles.
        </p>
        <p>
          Guest customers have no login. Role changes take effect on the next request. Refresh an
          open workspace to update its navigation.
        </p>
      </section>
      <div className="filters">
        <input
          type="search"
          aria-label="Search accounts"
          placeholder="Name, email or phone"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(0);
          }}
        />
        <button disabled={!page} onClick={() => setPage(page - 1)}>
          Previous
        </button>
        <span>Page {page + 1}</span>
        <button
          disabled={(list.data?.accounts.length ?? 0) <= 50}
          onClick={() => setPage(page + 1)}
        >
          Next
        </button>
      </div>
      {list.isError ? (
        <p role="alert">Could not load accounts. Use Refresh to retry.</p>
      ) : !list.data ? (
        <p role="status">Loading accounts…</p>
      ) : !list.data.accounts.length ? (
        <p>No matching accounts.</p>
      ) : (
        <div className="sheet">
          <table aria-label="Account roles">
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Phone</th>
                <th>Role</th>
                <th>Access</th>
              </tr>
            </thead>
            <tbody>
              {list.data.accounts.slice(0, 50).map((a) => (
                <tr key={a.id}>
                  <td data-label="Name">
                    <span>
                      {a.name || "—"}
                      {a.id === actor ? " (you)" : ""}
                    </span>
                  </td>
                  <td data-label="Email">
                    <span>{a.email || "—"}</span>
                  </td>
                  <td data-label="Phone">
                    <span>{a.phone || "—"}</span>
                  </td>
                  <td data-label="Role">
                    <strong>{a.role}</strong>
                  </td>
                  <td data-label="Access">
                    {a.protected ? (
                      <span className="inline-flex items-center gap-2">
                        <LockKeyhole size={15} />
                        Protected
                      </span>
                    ) : !list.data?.canManage ? (
                      "View only"
                    ) : a.role === "Artist" && !a.eligible ? (
                      "Verified login required"
                    ) : (
                      <button
                        disabled={change.isPending || list.isFetching}
                        onClick={() => requestChange(a)}
                      >
                        {a.role === "Admin" ? "Return to Artist" : "Make Admin"}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
