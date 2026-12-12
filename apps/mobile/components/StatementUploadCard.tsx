import React, { useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import * as Haptics from "expo-haptics";
import { FLOAT_RADII, FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import { ApiError } from "@float/api-client";
import type { StatementUploadSummary } from "@float/api-client";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient } from "@/lib/api";
import { mapApiError } from "@/lib/errors";
import { Button, Card, SectionTitle } from "@/components/ui";

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export function StatementUploadCard({ onUploaded }: { onUploaded?: () => Promise<void> | void }) {
  const { palette, language } = useApp();
  const fontBody = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamRegular : FLOAT_TYPOGRAPHY.bodyFamily;
  const fontSemi = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamSemiBold : FLOAT_TYPOGRAPHY.headingFamily;

  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [summary, setSummary] = useState<StatementUploadSummary | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const handleCancel = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setUploading(false);
    setProgress(0);
    setErrorMsg("Upload cancelled.");
  };

  const handlePickAndUpload = async () => {
    if (uploading) return;
    setErrorMsg(null);
    setSummary(null);

    const res = await DocumentPicker.getDocumentAsync({
      type: [
        "application/pdf",
        "text/csv",
        "text/comma-separated-values",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "*/*",
      ],
      copyToCacheDirectory: true,
    });
    if (res.canceled || !res.assets || res.assets.length === 0) return;

    const asset = res.assets[0];
    const nameLower = (asset.name || "").toLowerCase();
    if (nameLower.endsWith(".xlsx") || nameLower.endsWith(".xls")) {
      setErrorMsg(
        "XLSX uploads are not supported yet (415). Please export your bank statement as CSV or an unlocked text-based PDF."
      );
      return;
    }
    if (!nameLower.endsWith(".pdf") && !nameLower.endsWith(".csv")) {
      setErrorMsg("Unsupported file type (415). Only CSV and text-based PDF files are supported.");
      return;
    }
    if (typeof asset.size === "number" && asset.size > MAX_UPLOAD_BYTES) {
      setErrorMsg("File exceeds the 10 MB upload limit (413).");
      return;
    }

    setUploading(true);
    setProgress(5);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const api = getMobileApiClient();
      let accounts = await api.plan.getAccounts();
      if (accounts.length === 0) {
        const created = await api.plan.createAccount({
          name: "Primary Bank",
          account_type: "savings",
          institution_name: "Primary Bank",
          currency: "INR",
          initial_balance: 0,
        });
        accounts = [created];
      }

      const form = new FormData();
      form.append("account_id", accounts[0].id);
      form.append("format", nameLower.endsWith(".pdf") ? "pdf" : "csv");
      form.append("file", {
        uri: asset.uri,
        name: asset.name,
        type: asset.mimeType || (nameLower.endsWith(".pdf") ? "application/pdf" : "text/csv"),
      } as unknown as Blob);

      const out = await api.plan.uploadStatementFile(form, {
        onProgress: (pct) => setProgress(pct),
        signal: controller.signal,
      });
      setSummary(out);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      await onUploaded?.();
    } catch (err) {
      const mapped = mapApiError(err);
      const status = err instanceof ApiError ? err.status : 0;
      if (status === 413) {
        setErrorMsg("Uploaded file is too large (413). Maximum allowed size is 10 MB.");
      } else if (status === 415) {
        setErrorMsg(
          mapped.message ||
            "Unsupported media type (415). XLSX is not supported; use CSV or an unlocked text-based PDF."
        );
      } else if (/password|encrypt/i.test(mapped.message)) {
        setErrorMsg("This PDF is password-protected. Please unlock it or export as CSV before uploading.");
      } else if (/scan|image|ocr|no text/i.test(mapped.message)) {
        setErrorMsg("This appears to be a scanned/image PDF with no extractable text. Please upload a digital PDF or CSV.");
      } else {
        setErrorMsg(mapped.message);
      }
    } finally {
      abortRef.current = null;
      setUploading(false);
    }
  };

  return (
    <Card testID="mobile-upload-card">
      <SectionTitle>Upload Statement (PDF / CSV)</SectionTitle>
      <Text style={{ color: palette.cardMute, fontSize: 12, fontFamily: fontBody }}>
        Supports text-based PDF and CSV statements up to 10 MB. Password-protected or scanned PDFs and XLSX files are rejected cleanly.
      </Text>

      {uploading && (
        <View style={styles.progressWrap}>
          <View style={[styles.progressTrack, { backgroundColor: palette.cardLine }]}>
            <View style={[styles.progressFill, { width: `${progress}%`, backgroundColor: palette.accent }]} />
          </View>
          <View style={styles.rowBetween}>
            <Text style={{ color: palette.cardMute, fontSize: 12, fontFamily: fontBody }}>
              Uploading... {progress}%
            </Text>
            <Button label="Cancel" variant="secondary" onPress={handleCancel} />
          </View>
        </View>
      )}

      {errorMsg && (
        <Text accessibilityRole="alert" style={{ color: palette.bad, fontSize: 12, fontFamily: fontBody }}>
          {errorMsg}
        </Text>
      )}

      {summary && (
        <View style={[styles.summaryBox, { borderColor: palette.ok, backgroundColor: palette.cardSoft }]}>
          <Text style={{ color: palette.ink, fontSize: 13, fontFamily: fontSemi }}>
            Imported {summary.imported_count} transaction(s)
          </Text>
          <Text style={{ color: palette.cardMute, fontSize: 12, fontFamily: fontBody }}>
            Parsed: {summary.total_parsed} • Duplicates skipped: {summary.duplicates_skipped}
          </Text>
        </View>
      )}

      {!uploading && (
        <Button label="Pick PDF or CSV Statement" onPress={handlePickAndUpload} />
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  progressWrap: { gap: 8 },
  progressTrack: { height: 6, borderRadius: 999, overflow: "hidden" },
  progressFill: { height: 6, borderRadius: 999 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  summaryBox: {
    borderRadius: FLOAT_RADII.md,
    borderWidth: 1,
    padding: FLOAT_SPACING.sm,
    gap: 2,
  },
});
