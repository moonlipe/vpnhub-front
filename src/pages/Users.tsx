import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api, errMsg, type PendingRegistration, type Profile, type User } from "../api/client";
import { useApp } from "../context/app-context";
import { checkboxCls } from "../components/PermToggle";
import { ThemeToggle } from "../components/ThemeToggle";
import {
  Alert,
  Avatar,
  Button,
  Card,
  Chip,
  Empty,
  Field,
  IconButton,
  Input,
  Modal,
  PageHeader,
  SectionTitle,
  Spinner,
  T,
  Toggle,
  cx,
} from "../components/ui";
import { fmtDateTime, initials } from "../lib/format";

export function Users() {
  const { whoami, toast, refreshWhoami } = useApp();
  const me = whoami!;

  const [users, setUsers] = useState<User[] | null>(null);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [invitations, setInvitations] = useState<PendingRegistration[]>([]);
  const [error, setError] = useState("");
  const [inviting, setInviting] = useState(false);
  const [editing, setEditing] = useState<User | null>(null);
  const [deleting, setDeleting] = useState<User | null>(null);
  const [revokingKeys, setRevokingKeys] = useState<User | null>(null);
  const [busyOp, setBusyOp] = useState(false);

  const load = useCallback(async () => {
    setError("");
    try {
      const [uRes, pRes, iRes] = await Promise.all([
        api.users(),
        api.profiles(),
        api.invitations(),
      ]);
      setUsers(uRes.users ?? []);
      setProfiles(pRes.profiles ?? []);
      setInvitations(iRes.invitations ?? []);
    } catch (e) {
      setError(errMsg(e));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (!users) return error ? <Alert>{error}</Alert> : <Spinner />;

  const userProfiles = (uid: number) =>
    profiles.filter((p) => (p.member_ids ?? []).includes(uid));

  const cancelInvite = async (inv: PendingRegistration) => {
    try {
      await api.cancelInvitation(inv.id);
      toast(`Convite para ${inv.email} cancelado.`);
      await load();
    } catch (e) {
      toast(errMsg(e), "error");
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setBusyOp(true);
    try {
      await api.deleteUser(deleting.id);
      toast(`Usuário "${deleting.username}" excluído.`);
      setDeleting(null);
      await load();
      await refreshWhoami();
    } catch (e) {
      toast(errMsg(e), "error");
    } finally {
      setBusyOp(false);
    }
  };

  const confirmRevokeKeys = async () => {
    if (!revokingKeys) return;
    setBusyOp(true);
    try {
      const res = await api.revokeUserKeys(revokingKeys.id);
      toast(`${res.revoked_keys} chave(s) de "${revokingKeys.username}" revogada(s).`);
      setRevokingKeys(null);
    } catch (e) {
      toast(errMsg(e), "error");
    } finally {
      setBusyOp(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Usuários & Convites"
        description="Convide operadores via SMTP, gerencie perfis de acesso e revogue chaves de API."
      >
        <ThemeToggle />
        <Button variant="primary" icon="mail" onClick={() => setInviting(true)}>
          Convidar usuário
        </Button>
      </PageHeader>

      {error && <Alert onClose={() => setError("")}>{error}</Alert>}

      <Card className="flex flex-col gap-gutter-md">
        <SectionTitle
          title={`Usuários ativos (${users.length})`}
          description="Perfis de acesso são gerenciados em Perfis de Acesso ou ao editar um usuário."
        />
        {users.length === 0 ? (
          <Empty icon="group" title="Nenhum usuário cadastrado" />
        ) : (
          <div className="flex flex-col divide-y divide-light-outline-variant/40 dark:divide-dark-outline-variant/40">
            {users.map((u) => {
              const isSelf = u.id === me.user.id;
              const uProfs = userProfiles(u.id);
              return (
                <div key={u.id} className="py-gutter-md flex flex-col lg:flex-row lg:items-center justify-between gap-gutter-md">
                  <div className="flex items-center gap-gutter-md min-w-0">
                    <Avatar text={initials(u.display_name || u.username)} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-gutter-xs flex-wrap">
                        <span className={cx("font-title text-title-sm", T.text)}>
                          {u.display_name || u.username}
                        </span>
                        <span className={cx("font-mono text-mono-sm", T.muted)}>@{u.username}</span>
                        {u.is_admin && <Chip tone="warning">Superadmin</Chip>}
                        {u.disabled && <Chip tone="error">Desativado</Chip>}
                        {isSelf && <Chip tone="success">Você</Chip>}
                      </div>
                      <p className={cx("font-body text-body-sm truncate", T.muted)}>
                        {u.email} · criado em {fmtDateTime(u.created_at)}
                      </p>
                      <div className="flex flex-wrap gap-gutter-xs mt-1">
                        {uProfs.map((p) => (
                          <Chip key={p.id}>{p.name}</Chip>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-gutter-xs shrink-0 flex-wrap">
                    <Button
                      variant="ghost"
                      icon="key_off"
                      onClick={() => setRevokingKeys(u)}
                    >
                      Revogar chaves
                    </Button>
                    <IconButton
                      icon="edit"
                      label={`Editar ${u.username}`}
                      onClick={() => setEditing(u)}
                    />
                    {!isSelf && (
                      <IconButton
                        icon="delete"
                        label={`Excluir ${u.username}`}
                        onClick={() => setDeleting(u)}
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <Card className="flex flex-col gap-gutter-md">
        <SectionTitle
          title={`Convites pendentes (${invitations.length})`}
          description="Usuários convidados só são criados após confirmar o token enviado por e-mail."
        />
        {invitations.length === 0 ? (
          <p className={cx("font-body text-body-sm", T.muted)}>Nenhum convite pendente no momento.</p>
        ) : (
          <div className="flex flex-col divide-y divide-light-outline-variant/40 dark:divide-dark-outline-variant/40">
            {invitations.map((inv) => (
              <div key={inv.id} className="py-gutter-sm flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm">
                <div className="min-w-0">
                  <div className="flex items-center gap-gutter-xs flex-wrap">
                    <span className={cx("font-body text-label-lg", T.text)}>{inv.email}</span>
                    {inv.username && <span className={cx("font-mono text-mono-sm", T.muted)}>@{inv.username}</span>}
                    {inv.is_admin && <Chip tone="warning">Superadmin</Chip>}
                  </div>
                  <p className={cx("font-body text-body-sm", T.muted)}>
                    Expira em {fmtDateTime(inv.expires_at)}
                  </p>
                </div>
                <Button variant="ghost" icon="cancel" onClick={() => cancelInvite(inv)}>
                  Cancelar convite
                </Button>
              </div>
            ))}
          </div>
        )}
      </Card>

      {inviting && (
        <InviteUserModal
          profiles={profiles}
          canGrantAdmin={me.access.admin}
          onClose={() => setInviting(false)}
          onInvited={() => {
            setInviting(false);
            toast("Convite enviado por e-mail.");
            void load();
          }}
        />
      )}

      {editing && (
        <EditUserModal
          user={editing}
          profiles={profiles}
          initialProfileIds={userProfiles(editing.id).map((p) => p.id)}
          isSelf={editing.id === me.user.id}
          canGrantAdmin={me.access.admin}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            toast("Usuário atualizado.");
            void load();
          }}
        />
      )}

      {deleting && (
        <Modal
          title={`Excluir ${deleting.username}`}
          onClose={() => setDeleting(null)}
          footer={
            <>
              <Button variant="outline" onClick={() => setDeleting(null)}>
                Cancelar
              </Button>
              <Button variant="danger" icon="delete" busy={busyOp} onClick={confirmDelete}>
                Excluir
              </Button>
            </>
          }
        >
          <p className={cx("font-body text-body-md", T.muted)}>
            Tem certeza que deseja excluir o usuário <strong>{deleting.username}</strong> ({deleting.email})? Todas as suas sessões e chaves serão encerradas.
          </p>
        </Modal>
      )}

      {revokingKeys && (
        <Modal
          title={`Revogar todas as chaves de ${revokingKeys.username}`}
          onClose={() => setRevokingKeys(null)}
          footer={
            <>
              <Button variant="outline" onClick={() => setRevokingKeys(null)}>
                Cancelar
              </Button>
              <Button variant="danger" icon="key_off" busy={busyOp} onClick={confirmRevokeKeys}>
                Revogar chaves
              </Button>
            </>
          }
        >
          <p className={cx("font-body text-body-md", T.muted)}>
            Todas as chaves de API operacionais de <strong>{revokingKeys.username}</strong> serão revogadas imediatamente.
          </p>
        </Modal>
      )}
    </>
  );
}

function InviteUserModal({
  profiles,
  canGrantAdmin,
  onClose,
  onInvited,
}: {
  profiles: Profile[];
  canGrantAdmin: boolean;
  onClose: () => void;
  onInvited: () => void;
}) {
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [profileIds, setProfileIds] = useState<number[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const toggleProfile = (id: number) => {
    setProfileIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api.inviteUser({
        email: email.trim(),
        username: username.trim() || undefined,
        display_name: displayName.trim() || undefined,
        is_admin: isAdmin,
        profile_ids: profileIds,
      });
      onInvited();
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Convidar usuário por e-mail" onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-gutter-md">
        {error && <Alert>{error}</Alert>}
        <Field label="E-mail">
          <Input type="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
        </Field>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
          <Field label="Usuário sugerido (opcional)">
            <Input maxLength={40} value={username} onChange={(e) => setUsername(e.target.value)} />
          </Field>
          <Field label="Nome de exibição (opcional)">
            <Input maxLength={80} value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
          </Field>
        </div>
        {canGrantAdmin && (
          <div className="flex items-center justify-between py-gutter-xs">
            <div>
              <p className={cx("font-body text-label-lg", T.text)}>Superadministrador</p>
              <p className={cx("font-body text-body-sm", T.muted)}>Acesso irrestrito a todos os túneis e configurações.</p>
            </div>
            <Toggle on={isAdmin} onChange={setIsAdmin} label="Superadministrador" />
          </div>
        )}
        {profiles.length > 0 && (
          <div className="flex flex-col gap-gutter-xs">
            <span className={cx("font-body text-label-md", T.text)}>Perfis de acesso</span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-xs">
              {profiles.map((p) => (
                <label key={p.id} className="flex items-center gap-gutter-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={profileIds.includes(p.id)}
                    onChange={() => toggleProfile(p.id)}
                    className={checkboxCls}
                  />
                  <span className={cx("font-body text-body-sm", T.text)}>{p.name}</span>
                </label>
              ))}
            </div>
          </div>
        )}
        <div className="flex justify-end gap-gutter-sm pt-gutter-sm">
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" variant="primary" icon="send" busy={busy}>
            Enviar convite
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function EditUserModal({
  user,
  profiles,
  initialProfileIds,
  isSelf,
  canGrantAdmin,
  onClose,
  onSaved,
}: {
  user: User;
  profiles: Profile[];
  initialProfileIds: number[];
  isSelf: boolean;
  canGrantAdmin: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [displayName, setDisplayName] = useState(user.display_name);
  const [isAdmin, setIsAdmin] = useState(user.is_admin);
  const [disabled, setDisabled] = useState(user.disabled);
  const [profileIds, setProfileIds] = useState<number[]>(initialProfileIds);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const toggleProfile = (id: number) => {
    setProfileIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api.updateUser(user.id, {
        display_name: displayName.trim(),
        ...(canGrantAdmin && !isSelf ? { is_admin: isAdmin } : {}),
        ...(!isSelf ? { disabled } : {}),
        profile_ids: profileIds,
      });
      onSaved();
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={`Editar @${user.username}`} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-gutter-md">
        {error && <Alert>{error}</Alert>}
        <Field label="Nome de exibição">
          <Input maxLength={80} value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
        </Field>
        <Field label="E-mail">
          <Input type="email" value={user.email} disabled />
        </Field>
        {canGrantAdmin && !isSelf && (
          <div className="flex items-center justify-between py-gutter-xs">
            <span className={cx("font-body text-label-lg", T.text)}>Superadministrador</span>
            <Toggle on={isAdmin} onChange={setIsAdmin} label="Superadministrador" />
          </div>
        )}
        {!isSelf && (
          <div className="flex items-center justify-between py-gutter-xs">
            <span className={cx("font-body text-label-lg", T.text)}>Conta desativada</span>
            <Toggle on={disabled} onChange={setDisabled} label="Conta desativada" />
          </div>
        )}
        {profiles.length > 0 && (
          <div className="flex flex-col gap-gutter-xs">
            <span className={cx("font-body text-label-md", T.text)}>Perfis de acesso</span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-xs">
              {profiles.map((p) => (
                <label key={p.id} className="flex items-center gap-gutter-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={profileIds.includes(p.id)}
                    onChange={() => toggleProfile(p.id)}
                    className={checkboxCls}
                  />
                  <span className={cx("font-body text-body-sm", T.text)}>{p.name}</span>
                </label>
              ))}
            </div>
          </div>
        )}
        <div className="flex justify-end gap-gutter-sm pt-gutter-sm">
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" variant="primary" icon="save" busy={busy}>
            Salvar
          </Button>
        </div>
      </form>
    </Modal>
  );
}
