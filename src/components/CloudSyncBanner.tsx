import React, { useState, useEffect } from 'react';
import { User } from 'firebase/auth';
import {
  Cloud,
  CloudOff,
  CloudUpload,
  Download,
  ShieldCheck,
  Users,
  CheckCircle2,
  AlertTriangle,
  X,
  Plus,
  Trash2,
  RefreshCw,
  LogIn,
} from 'lucide-react';
import {
  AuthorizedStaffRecord,
  isBootstrappedAdminEmail,
  listAuthorizedStaffEmails,
  addAuthorizedStaffEmail,
  removeAuthorizedStaffEmail,
} from '../services/clinicCloudSync';

interface CloudSyncBannerProps {
  user: User | null;
  authReady: boolean;
  cloudConnected: boolean;
  cloudPermissionError: string | null;
  unsyncedBookingsCount: number;
  unsyncedCustomersCount: number;
  isUploadingLocalDelta: boolean;
  autoSheetPushActive: boolean;
  cloudStatusMessage: string | null;
  onSignIn: () => void;
  onUploadLocalDelta: () => Promise<void>;
  onDownloadBackup: () => void;
  isDarkMode?: boolean;
}

export const CloudSyncBanner: React.FC<CloudSyncBannerProps> = ({
  user,
  authReady,
  cloudConnected,
  cloudPermissionError,
  unsyncedBookingsCount,
  unsyncedCustomersCount,
  isUploadingLocalDelta,
  autoSheetPushActive,
  cloudStatusMessage,
  onSignIn,
  onUploadLocalDelta,
  onDownloadBackup,
  isDarkMode = false,
}) => {
  const [isStaffModalOpen, setIsStaffModalOpen] = useState(false);
  const [staffList, setStaffList] = useState<AuthorizedStaffRecord[]>([]);
  const [isLoadingStaff, setIsLoadingStaff] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState<'staff' | 'admin'>('staff');
  const [newLabel, setNewLabel] = useState('');
  const [staffFeedback, setStaffFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  const isAdmin = isBootstrappedAdminEmail(user?.email);
  const hasUnsyncedLocalData = unsyncedBookingsCount > 0 || unsyncedCustomersCount > 0;

  const loadStaff = async () => {
    setIsLoadingStaff(true);
    setStaffFeedback(null);
    try {
      const records = await listAuthorizedStaffEmails();
      setStaffList(records);
    } catch (err: any) {
      setStaffFeedback({
        type: 'err',
        text: err?.message || 'Could not load authorized staff list.',
      });
    } finally {
      setIsLoadingStaff(false);
    }
  };

  useEffect(() => {
    if (isStaffModalOpen && user && isAdmin) {
      loadStaff();
    }
  }, [isStaffModalOpen, user?.uid, isAdmin]);

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !newEmail.trim()) return;
    setStaffFeedback(null);
    try {
      await addAuthorizedStaffEmail(newEmail, newRole, newLabel || 'Wellthera Staff', user.uid);
      setNewEmail('');
      setNewLabel('');
      setNewRole('staff');
      setStaffFeedback({
        type: 'ok',
        text: 'Staff email authorized! That account can now sign in and sync live.',
      });
      await loadStaff();
    } catch (err: any) {
      setStaffFeedback({
        type: 'err',
        text: err?.message || 'Failed to add authorized email.',
      });
    }
  };

  const handleRemoveStaff = async (email: string) => {
    setStaffFeedback(null);
    try {
      await removeAuthorizedStaffEmail(email);
      setStaffFeedback({ type: 'ok', text: `Removed access for ${email}.` });
      await loadStaff();
    } catch (err: any) {
      setStaffFeedback({
        type: 'err',
        text: err?.message || 'Failed to remove email.',
      });
    }
  };

  if (!authReady) return null;

  return (
    <div className="max-w-7xl mx-auto w-full px-4 lg:px-6 pt-3 space-y-2">
      {/* Main Cloud Sync Status Strip */}
      {!user ? (
        <div
          className={`rounded-xl border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs transition-colors ${
            isDarkMode
              ? 'bg-[#1a1e13] border-[#343a27] text-[#f9f8f5]'
              : 'bg-[#edf0e6] border-[#bcc2a4] text-[#332e1e]'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <CloudOff className="w-4 h-4 text-[#686e4a] dark:text-[#c7ccaa] shrink-0" />
            <span className="leading-snug">
              <strong>Cloud Sync Paused (Local Browser Mode):</strong> Sign in with Google to sync
              appointments, patients &amp; settings live between Front Desk and Management PCs.
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onDownloadBackup}
              className={`px-3 py-1.5 rounded-full border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                isDarkMode
                  ? 'bg-[#14160e] border-[#292e1e] text-[#c7ccaa] hover:bg-[#252a1c]'
                  : 'bg-white border-[#bcc2a4] text-[#52573a] hover:bg-[#f9f8f5]'
              }`}
              title="Download full JSON backup of all local clinic records"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Backup JSON</span>
            </button>
            <button
              type="button"
              onClick={onSignIn}
              className="px-3.5 py-1.5 rounded-full bg-[#686e4a] hover:bg-[#52573a] text-white font-semibold text-xs flex items-center gap-1.5 shadow-xs cursor-pointer transition-colors"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Sign in with Google</span>
            </button>
          </div>
        </div>
      ) : cloudPermissionError ? (
        <div
          className={`rounded-xl border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs ${
            isDarkMode
              ? 'bg-amber-950/30 border-amber-800/70 text-amber-200'
              : 'bg-amber-50 border-amber-300 text-amber-950'
          }`}
        >
          <div className="flex items-center gap-2.5 flex-1 min-w-[240px]">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>{cloudPermissionError}</span>
          </div>
          <button
            type="button"
            onClick={onDownloadBackup}
            className="px-3 py-1.5 rounded-full border border-amber-400 bg-white/80 dark:bg-black/20 font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download Backup JSON</span>
          </button>
        </div>
      ) : (
        <div
          className={`rounded-xl border px-3.5 py-2 flex flex-wrap items-center justify-between gap-2.5 text-xs transition-colors ${
            isDarkMode
              ? 'bg-[#181b12] border-[#292e1e] text-[#c7ccaa]'
              : 'bg-white border-[#e7e3da] text-[#332e1e]'
          }`}
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <Cloud className="w-3.5 h-3.5" />
              <span>{cloudConnected ? 'Cloud Sync Live' : 'Connecting Cloud...'}</span>
            </span>
            <span className="opacity-40">|</span>
            <span className="opacity-75">{user.email}</span>
            {autoSheetPushActive && (
              <>
                <span className="opacity-40">|</span>
                <span className="inline-flex items-center gap-1 text-[#686e4a] dark:text-[#c7ccaa] font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Auto-Save to Google Sheet ON</span>
                </span>
              </>
            )}
            {cloudStatusMessage && (
              <>
                <span className="opacity-40">|</span>
                <span className="text-emerald-700 dark:text-emerald-300 font-medium">
                  {cloudStatusMessage}
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onDownloadBackup}
              className={`px-2.5 py-1 rounded-full border text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                isDarkMode
                  ? 'bg-[#14160e] border-[#292e1e] text-[#c7ccaa] hover:bg-[#252a1c]'
                  : 'bg-[#f9f8f5] border-[#e7e3da] text-[#52573a] hover:bg-[#f0ede6]'
              }`}
              title="Download full JSON backup of all patients, appointments, partners & team"
            >
              <Download className="w-3 h-3" />
              <span>Backup JSON</span>
            </button>

            {isAdmin && (
              <button
                type="button"
                onClick={() => setIsStaffModalOpen(true)}
                className={`px-2.5 py-1 rounded-full border text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                  isDarkMode
                    ? 'bg-[#14160e] border-[#343a27] text-[#e6b000] hover:bg-[#252a1c]'
                    : 'bg-[#edf0e6] border-[#bcc2a4] text-[#52573a] hover:bg-[#dfe4d3]'
                }`}
                title="Authorize Front Desk or Manager Google emails for Cloud Sync"
              >
                <Users className="w-3 h-3" />
                <span>Staff Access</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Unsynced Local Data Rescue Bar (Front Desk PC -> Cloud) */}
      {user && cloudConnected && !cloudPermissionError && hasUnsyncedLocalData && (
        <div
          className={`rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs ${
            isDarkMode
              ? 'bg-amber-950/30 border-amber-700/70 text-amber-100'
              : 'bg-amber-50 border-amber-300 text-amber-950'
          }`}
        >
          <div className="flex items-start sm:items-center gap-2.5 flex-1 min-w-[260px]">
            <CloudUpload className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5 sm:mt-0" />
            <div>
              <strong>Local Data Ready to Sync to Cloud:</strong> This browser has{' '}
              <strong>{unsyncedBookingsCount}</strong> appointment(s) and{' '}
              <strong>{unsyncedCustomersCount}</strong> patient update(s) not yet uploaded to
              Wellthera Cloud. Upload now so Management &amp; other computers see them immediately.
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onDownloadBackup}
              className="px-3 py-1.5 rounded-full border border-amber-400 bg-white dark:bg-[#14160e] text-amber-950 dark:text-amber-100 font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>1. Backup JSON</span>
            </button>
            <button
              type="button"
              disabled={isUploadingLocalDelta}
              onClick={onUploadLocalDelta}
              className="px-4 py-1.5 rounded-full bg-[#686e4a] hover:bg-[#52573a] disabled:opacity-50 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm cursor-pointer transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isUploadingLocalDelta ? 'animate-spin' : ''}`} />
              <span>
                {isUploadingLocalDelta ? 'Uploading to Cloud...' : '2. Upload Local Data to Cloud'}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Admin Staff Access Modal */}
      {isStaffModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div
            className={`max-w-lg w-full rounded-2xl border shadow-xl p-5 space-y-4 ${
              isDarkMode
                ? 'bg-[#181b12] border-[#292e1e] text-[#f9f8f5]'
                : 'bg-white border-[#e7e3da] text-[#332e1e]'
            }`}
          >
            <div className="flex items-center justify-between border-b border-inherit pb-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-[#686e4a]" />
                <div>
                  <h3 className="font-serif font-bold text-base">
                    Authorized Clinic Staff (Cloud Sync)
                  </h3>
                  <p className="text-[11px] opacity-70">
                    All verified <strong>@wellthera.ca</strong> emails have automatic access. Add
                    personal Gmail accounts (Front Desk, Samuel, etc.) below.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsStaffModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {staffFeedback && (
              <div
                className={`p-2.5 rounded-xl text-xs font-medium border ${
                  staffFeedback.type === 'ok'
                    ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                    : 'bg-red-50 dark:bg-red-950/30 border-red-300 dark:border-red-800 text-red-800 dark:text-red-200'
                }`}
              >
                {staffFeedback.text}
              </div>
            )}

            <form onSubmit={handleAddStaff} className="space-y-2.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="email"
                  required
                  placeholder="Google email (e.g. frontdesk@gmail.com)"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  className={`px-3 py-2 rounded-xl border text-xs ${
                    isDarkMode
                      ? 'bg-[#14160e] border-[#292e1e] text-[#f9f8f5]'
                      : 'bg-[#f9f8f5] border-[#bcc2a4] text-[#332e1e]'
                  }`}
                />
                <input
                  type="text"
                  placeholder="Label (e.g. Front Desk PC, Samuel)"
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  className={`px-3 py-2 rounded-xl border text-xs ${
                    isDarkMode
                      ? 'bg-[#14160e] border-[#292e1e] text-[#f9f8f5]'
                      : 'bg-[#f9f8f5] border-[#bcc2a4] text-[#332e1e]'
                  }`}
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as 'staff' | 'admin')}
                  className={`px-3 py-2 rounded-xl border text-xs ${
                    isDarkMode
                      ? 'bg-[#14160e] border-[#292e1e] text-[#f9f8f5]'
                      : 'bg-[#f9f8f5] border-[#bcc2a4] text-[#332e1e]'
                  }`}
                >
                  <option value="staff">Role: Clinic Staff (Front Desk / Operations)</option>
                  <option value="admin">Role: Clinic Admin (Full Access)</option>
                </select>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#686e4a] hover:bg-[#52573a] text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Authorize Email</span>
                </button>
              </div>
            </form>

            <div className="space-y-1.5 max-h-56 overflow-y-auto border-t border-inherit pt-3 text-xs">
              <div className="flex items-center justify-between px-2 py-1.5 rounded-lg bg-[#edf0e6]/60 dark:bg-[#14160e]">
                <div>
                  <span className="font-bold">bruno@weflyus.com</span>
                  <span className="ml-2 text-[10px] opacity-70">Primary Clinic Admin</span>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-[#686e4a] text-white text-[10px] font-bold">
                  Owner
                </span>
              </div>
              <div className="flex items-center justify-between px-2 py-1.5 rounded-lg bg-[#edf0e6]/60 dark:bg-[#14160e]">
                <div>
                  <span className="font-bold">brunobiazzini@gmail.com</span>
                  <span className="ml-2 text-[10px] opacity-70">Primary Clinic Admin</span>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-[#686e4a] text-white text-[10px] font-bold">
                  Owner
                </span>
              </div>

              {isLoadingStaff ? (
                <div className="py-4 text-center opacity-60">Loading staff list...</div>
              ) : staffList.length === 0 ? (
                <div className="py-3 text-center opacity-60">
                  No extra personal Gmail accounts added yet.
                </div>
              ) : (
                staffList.map((rec) => (
                  <div
                    key={rec.email}
                    className={`flex items-center justify-between px-2.5 py-2 rounded-lg border ${
                      isDarkMode ? 'border-[#292e1e] bg-[#14160e]' : 'border-[#e7e3da] bg-[#f9f8f5]'
                    }`}
                  >
                    <div>
                      <div className="font-semibold">{rec.email}</div>
                      <div className="text-[10px] opacity-70">
                        {rec.label || 'Authorized Staff'} • {rec.role}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveStaff(rec.email)}
                      className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                      title="Revoke Cloud Sync access"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
