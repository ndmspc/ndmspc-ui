/**
 * NDMSPC UI — `NdmspcUserMenu`.
 *
 * The app's account-and-preferences menu: an avatar trigger (the signed-in user's picture, else a
 * person glyph) that opens a dropdown holding who is signed in, the theme, Settings (what the app
 * remembers in this browser — see `NdmspcSettingsDialog`), and sign-in/sign-out. It is a port of the
 * legacy app's `UserAccount` (`src/app_old`), rebuilt on the library's own auth service.
 *
 * The analytics answer is not here: it belongs beside the pulse in the app bar, which says which way it
 * went. This menu offers the things with no other home.
 *
 * Reads auth through `useOptionalNdmspcAuth()`, so it degrades to a signed-out menu when there is no
 * provider (a build with no sign-in method). Mount it inside the app bar.
 */
import {
  ChevronRight,
  LogIn,
  LogOut,
  Palette,
  Settings,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { useState } from "react";

import type { NdmspcUserProfile } from "../../auth/types";
import type { NdmspcAuthApi } from "../../react";
import { useOptionalNdmspcAuth } from "../../react/useOptionalNdmspcAuth";
import type { NdmspcTheme } from "../../theme";
import { setTheme, useNdmspcTheme } from "../../theme";
import { cn } from "../../utils";
import { rememberSignIn } from "../NdmspcLogin/remember";
import {
  displayNameOf,
  expiryTone,
  expiryToneClass,
  formatDuration,
  meaningfulRoles,
} from "../common/profile";
import { Ticker, UserAvatar } from "../common/userParts";
import NdmspcSettingsDialog from "../NdmspcSettings/NdmspcSettingsDialog";
import { Button } from "../ui/button";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuRadioGroup,
  MenuRadioItem,
  MenuRadioItemIndicator,
  MenuSeparator,
  MenuSub,
  MenuSubTrigger,
  MenuTrigger,
} from "../ui/menu";

export interface NdmspcUserMenuProps {
  className?: string;
  /**
   * The UI build label shown under the token expiry (e.g. `v1.2.3`, `dev · index-abc.js`). The app
   * supplies it; the menu shows nothing when it is omitted.
   */
  version?: string;
}

const ICON = "h-3.5 w-3.5 shrink-0";

export default function NdmspcUserMenu({ className, version }: NdmspcUserMenuProps) {
  const auth = useOptionalNdmspcAuth();
  const theme = useNdmspcTheme();
  // The settings dialog is opened from an item of this menu and lives beside it, so the menu's own
  // closing (which a chosen item does) leaves the dialog it opened standing.
  const [settingsOpen, setSettingsOpen] = useState(false);

  const profile = auth?.profile ?? null;
  const signedIn =
    auth !== null &&
    (auth.status === "authenticated" || auth.status === "signing-out") &&
    profile !== null;

  return (
    <>
      <Menu>
        <MenuTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Account and preferences"
              className={cn("rounded-full", className)}
            />
          }
        >
          {signedIn && profile ? (
            <UserAvatar profile={profile} className="h-6 w-6" />
          ) : (
            <UserRound className="h-4 w-4" />
          )}
        </MenuTrigger>

        <MenuContent className="w-64">
          {signedIn && profile ? (
            <ProfileHeader
              profile={profile}
              tokenExpiresAt={auth?.tokenExpiresAt ?? null}
              version={version}
            />
          ) : (
            <SignedOutHeader auth={auth} version={version} />
          )}

          <MenuSeparator />

          <MenuSub>
            <MenuSubTrigger>
              <Palette className={ICON} />
              Theme
              <ChevronRight className="ml-auto h-3.5 w-3.5 text-muted-foreground" />
            </MenuSubTrigger>
            <MenuContent side="inline-end" align="start">
              <MenuRadioGroup
                value={theme.theme}
                onValueChange={(value) => setTheme(value as NdmspcTheme)}
              >
                <MenuRadioItem value="system">
                  System
                  <MenuRadioItemIndicator />
                </MenuRadioItem>
                <MenuRadioItem value="light">
                  Light
                  <MenuRadioItemIndicator />
                </MenuRadioItem>
                <MenuRadioItem value="dark">
                  Dark
                  <MenuRadioItemIndicator />
                </MenuRadioItem>
              </MenuRadioGroup>
            </MenuContent>
          </MenuSub>

          <MenuItem onClick={() => setSettingsOpen(true)}>
            <Settings className={ICON} />
            Settings…
          </MenuItem>

          <MenuSeparator />

          {signedIn ? (
            <MenuItem
              variant="destructive"
              disabled={auth?.status === "signing-out"}
              onClick={() => {
                // Signing out forgets the remembered sign-in, or the next load would sign straight
                // back in.
                rememberSignIn("");
                void auth?.logout();
              }}
            >
              <LogOut className={ICON} />
              {auth?.status === "signing-out" ? "Signing out…" : "Sign out"}
            </MenuItem>
          ) : auth !== null && auth.options.length > 0 ? (
            auth.options.map((option) => (
              <MenuItem key={option.id} onClick={() => void auth.login(option.id)}>
                <LogIn className={ICON} />
                Sign in with {option.label}
              </MenuItem>
            ))
          ) : (
            <MenuItem disabled>
              <ShieldCheck className={ICON} />
              No sign-in method configured
            </MenuItem>
          )}
        </MenuContent>
      </Menu>

      <NdmspcSettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />
    </>
  );
}

/** Who is signed in: avatar, name, handle, email, token expiry and roles. Not interactive. */
function ProfileHeader({
  profile,
  tokenExpiresAt,
  version,
}: {
  profile: NdmspcUserProfile;
  tokenExpiresAt: number | null;
  version?: string;
}) {
  const roles = meaningfulRoles(profile);
  const expiryTimeLabel =
    tokenExpiresAt !== null ? new Date(tokenExpiresAt).toLocaleTimeString() : null;

  return (
    <div className="px-2 py-2">
      <div className="flex items-center gap-2">
        <UserAvatar profile={profile} className="h-8 w-8" />
        <div className="flex min-w-0 flex-col">
          <span className="truncate text-xs font-medium text-foreground">
            {displayNameOf(profile)}
          </span>
          {profile.username ? (
            <span className="truncate text-[11px] text-muted-foreground">@{profile.username}</span>
          ) : null}
          {profile.email ? (
            <span className="truncate text-[11px] text-muted-foreground">{profile.email}</span>
          ) : null}
        </div>
      </div>

      {tokenExpiresAt !== null && expiryTimeLabel !== null ? (
        <Ticker>
          {(now) => {
            const remainingMs = tokenExpiresAt - now;
            return (
              <p className={cn("mt-1.5 text-[11px]", expiryToneClass(expiryTone(remainingMs)))}>
                {expiryTone(remainingMs) === "expired"
                  ? `Token expired at ${expiryTimeLabel}`
                  : `Token expires in ${formatDuration(remainingMs)}`}
              </p>
            );
          }}
        </Ticker>
      ) : null}

      <VersionLine version={version} />

      {roles.length > 0 ? (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {roles.map((role) => (
            <span
              key={role}
              className="rounded-sm bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium uppercase text-primary"
            >
              {role}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** The build this page runs, under the identity block: release version or entry bundle. */
function VersionLine({ version }: { version?: string }) {
  if (!version) return null;
  return <p className="mt-1.5 font-mono text-[10px] text-muted-foreground/80">UI {version}</p>;
}

/** What to say when nobody is signed in. */
function SignedOutHeader({ auth, version }: { auth: NdmspcAuthApi | null; version?: string }) {
  return (
    <div className="px-2 py-1.5">
      <p className="text-[11px] text-muted-foreground">{signedOutMessage(auth)}</p>
      <VersionLine version={version} />
    </div>
  );
}

/** The one line explaining the signed-out state. */
function signedOutMessage(auth: NdmspcAuthApi | null): string {
  if (auth === null) return "Authentication is not configured";
  if (auth.status === "error" && auth.error !== null) return auth.error.message;
  if (auth.status === "initializing" || auth.status === "authenticating")
    return "Checking session…";
  return "Not signed in";
}
