# Pursuit Accelerator | Microsoft sign-in pilot

**Request for Aberdeen IT and the Vercel project administrator**

Please create a dedicated, single-tenant Microsoft Entra **Web** application for the Team 5 pursuit tool. Keep it separate from the SharePoint indexing identity. The planning workspace has separate access controls.

1. Confirm the canonical production hostname with the Vercel owner. The repository lists `https://pursuit-copilot.vercel.app`. Register the exact Web redirect URI `https://pursuit-copilot.vercel.app/api/auth/callback/azure-ad` if confirmed. For pilot testing, use a stable trusted staging URL with the same path and separate credentials. Avoid wildcard redirects and exposing credentials to arbitrary preview branches.
2. Require assignment in Enterprise Applications. Define **Users/Groups** app roles with values `Pursuit.User` and `Pursuit.Admin`. Assign approved Aberdeen employees only, excluding guests. Give two testers User and the designated evidence administrator Admin. Admin includes User access plus the search diagnostic and sync endpoints. Admin does not grant access to other people's pursuits.
3. Use the authorization code flow with OpenID Connect scopes `openid profile`. Keep normal MFA and Conditional Access policies. No additional Graph application permissions are needed for login. The existing indexing service still needs its own approved access.
4. Enter these server variables in the corresponding Vercel environment. Transfer credentials through an approved secret manager. Never send values in chat, email, source control or a ticket.

| Variable | Value |
| --- | --- |
| ENTRA_TENANT_ID | Aberdeen directory GUID |
| ENTRA_CLIENT_ID | Web app registration GUID |
| ENTRA_CLIENT_SECRET | Client secret value, with a named rotation owner |
| NEXTAUTH_SECRET | Independent, high-entropy session secret per environment, at least 32 random bytes |
| NEXTAUTH_URL | Exact origin of the target deployment, without the callback path |

## Acceptance before production

Redeploy staging with the variables set. Use synthetic files and an approved test evidence index only. Confirm Microsoft login and logout, sign-in denial for an unassigned user, and access denial for a different tenant. Verify that user B cannot open, stream, edit or reset A's pursuit, even with the link. Verify downloads require sign-in and only Admin can run a POST sync. The former GET sync is disabled. Update any scheduled sync callers before cutover.

Sessions stop authorizing new requests at ID token expiry or one hour after sign-in, whichever comes first. Role removal can take that long to affect existing sessions. In-flight requests may finish. Signing out ends the local app session. Microsoft SSO may remain active.

Existing pursuits without an owner are inaccessible by design. Identify any that need verified reassignment before rollout. The evidence index is shared among pilot users. Per-document SharePoint permissions are not reproduced by login. Confirm that all pilot users may see the indexed content before using real data.

References: [Microsoft app roles](https://learn.microsoft.com/en-us/entra/identity-platform/howto-add-app-roles-in-apps) · [Microsoft redirect URIs](https://learn.microsoft.com/en-us/entra/identity-platform/reply-url)
