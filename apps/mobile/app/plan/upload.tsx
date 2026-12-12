import React, { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import { useRouter } from "expo-router";
import { FLOAT_RADII, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import { ApiError, type AccountResponse, type StatementUploadSummary } from "@float/api-client";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient } from "@/lib/api";
import { mapApiError } from "@/lib/errors";
import { UpgradeSheet } from "@/components/UpgradeSheet";
import { Badge, Button, Card, Screen, ScreenHeader, SectionTitle } from "@/components/ui";

const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED_EXTS = [".csv", ".pdf", ".xlsx"];

export default function UploadStatementScreen() {
  const router = useRouter();
  const { palette } = useApp();
  const [accounts, setAccounts] = useState<AccountResponse[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState<string>("");
  const [pickedName, setPickedName] = useState<string | null>(null);
  const [pickedExt, setPickedExt] = useState<string | null>(null);
  const [csvContent, setCsvContent] = useState("");
  const [pdfPassword, setPdfPassword] = useState("");
  const [uploading, setUploading] = useState(false);
  const [progressText, setProgressText] = useState<string | null>(null);
  const [summary, setSummary] = useState<StatementUploadSummary | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [upgradeReason, setUpgradeReason] = useState<string | null>(null);
  const cancelledRef = useRef(false);

  useEffect(() => {
    (async () => {
      try {
        const api = getMobileApiClient();
        let list = await api.plan.getAccounts();
        if (list.length === 0) {
          const created = await api.plan.createAccount({
            name: "Primary Bank",
            account_type: "bank",
            institution_name: "Primary Bank",
          });
          list = [created];
        }
        setAccounts(list);
        setSelectedAccountId(list[0].id);
      } catch (err) {
        setErrorMsg(mapApiError(err).message);
      }
    })();
  }, []);

  const pickFile = async () => {
    setErrorMsg(null);
    setSummary(null);
    const res = await DocumentPicker.getDocumentAsync({
      type: ["text/csv", "text/comma-separated-values", "application/pdf", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
      copyToCacheDirectory: true,
    });
    if (res.canceled || !res.assets?.[0]) return;
    const asset = res.assets[0];
    const lower = (asset.name || "").toLowerCase();
    const ext = ALLOWED_EXTS.find((e) => lower.endsWith(e));
    if (!ext) {
      setErrorMsg("Unsupported file type (415). Please select a CSV, PDF, or XLSX bank statement.");
      return;
    }
    if (asset.size && asset.size > MAX_BYTES) {
      setErrorMsg("File exceeds 10 MB limit (413). Please trim or split the statement.");
      return;
    }
    setPickedName(asset.name);
    setPickedExt(ext);
    if (ext === ".csv") {
      try {
        const txt = await fetch(asset.uri).then((r) => r.text());
        if (txt.length > MAX_BYTES) {
          setErrorMsg("Statement content exceeds 10 MB limit (413).");
          return;
        }
        setCsvContent(txt);
      } catch {
        setErrorMsg("Could not read selected CSV file.");
      }
    } else {
      setCsvContent("");
    }
  };

  const handleUpload = async () => {
    if (uploading || !selectedAccountId) return;
    if (pickedExt && pickedExt !== ".csv") {
      setErrorMsg(
        pickedExt === ".pdf" && pdfPassword
          ? "Password-protected PDFs must be exported as CSV before upload (server PDF parser not yet enabled)."
          : `415 Unsupported Media Type: Server upload currently accepts CSV or SMS text. Export ${pickedExt.toUpperCase()} as CSV to import.`,
      );
      return;
    }
    if (!csvContent.trim()) {
      setErrorMsg("Pick a CSV file or paste CSV / SMS statement text below.");
      return;
    }

    cancelledRef.current = false;
    setUploading(true);
    setErrorMsg(null);
    setSummary(null);
    setProgressText("Validating and uploading statement...");

    try {
      const res = await getMobileApiClient().plan.uploadStatement({
        account_id: selectedAccountId,
        format: csvContent.includes(",") && csvContent.includes("\n") ? "csv" : "sms",
        content: csvContent,
      });
      if (!cancelledRef.current) {
        setSummary(res);
        setProgressText(null);
      }
    } catch (err) {
      if (cancelledRef.current) return;
      if (err instanceof ApiError && err.status === 403 && err.code === "plan_limit_reached") {
        setUpgradeReason(err.message);
        setUpgradeOpen(true);
      } else if (err instanceof ApiError && err.status === 415) {
        setErrorMsg("Unsupported statement format (415). Please upload CSV or SMS text.");
      } else {
        setErrorMsg(mapApiError(err).message);
      }
    } finally {
      setUploading(false);
      setProgressText(null);
    }
  };

  return (
    <Screen>
      <ScreenHeader
        title="Import Statement"
        subtitle="CSV / PDF / XLSX picker (10 MB max)"
        onPressBell={() => router.push("/notifications")}
      />

      <Card>
        <SectionTitle>Select File</SectionTitle>
        <Text style={[styles.caption, { color: palette.mute }]}>
          Account: {accounts.find((a) => a.id === selectedAccountId)?.name || "Primary Bank"} • Max 10 MB
        </Text>
        <View style={{ marginTop: 10, gap: 8 }}>
          <Button label="Choose Statement File (CSV / PDF / XLSX)" variant="secondary" onPress={pickFile} testID="upload-pick-btn" />
          {pickedName && <Badge label={`Selected: ${pickedName}`} tone="neutral" />}
          {pickedExt === ".pdf" && (
            <TextInput
              value={pdfPassword}
              onChangeText={setPdfPassword}
              secureTextEntry
              placeholder="PDF password (if protected)"
              placeholderTextColor={palette.mute}
              style={[styles.input, { color: palette.ink, borderColor: palette.line }]}
            />
          )}
        </View>
      </Card>

      <Card>
        <SectionTitle>Or Paste CSV / Bank SMS</SectionTitle>
        <TextInput
          value={csvContent}
          onChangeText={setCsvContent}
          multiline
          placeholder="date,amount,type,description&#10;2026-11-01,1200,debit,Electricity Bill"
          placeholderTextColor={palette.mute}
          style={[styles.textarea, { color: palette.ink, borderColor: palette.line }]}
          testID="upload-text-input"
        />
        <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
          <Button label={uploading ? "Uploading..." : "Upload Statement"} onPress={handleUpload} loading={uploading} testID="upload-submit-btn" />
          {uploading && (
            <Button
              label="Cancel"
              variant="secondary"
              onPress={() => {
                cancelledRef.current = true;
                setUploading(false);
                setProgressText("Upload cancelled.");
              }}
              testID="upload-cancel-btn"
            />
          )}
        </View>
        {progressText && <Text style={[styles.caption, { color: palette.accent, marginTop: 8 }]}>{progressText}</Text>}
      </Card>

      {errorMsg && (
        <Card style={{ borderColor: palette.bad, backgroundColor: palette.soft }}>
          <Text accessibilityRole="alert" style={{ color: palette.bad }}>{errorMsg}</Text>
        </Card>
      )}

      {summary && (
        <Card style={{ borderColor: palette.ok }} testID="upload-summary-card">
          <SectionTitle>Import Summary</SectionTitle>
          <Text style={[styles.body, { color: palette.ink }]}>
            Parsed: {summary.total_parsed} • Imported: {summary.imported_count} • Duplicates skipped: {summary.duplicates_skipped}
          </Text>
          {summary.duplicates_skipped > 0 && (
            <Text style={[styles.caption, { color: palette.warn }]}>
              {summary.duplicates_skipped} duplicate transaction(s) were already in your ledger and skipped.
            </Text>
          )}
        </Card>
      )}

      <UpgradeSheet visible={upgradeOpen} onClose={() => setUpgradeOpen(false)} reason={upgradeReason} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  caption: { fontSize: 12, marginTop: 4, fontFamily: FLOAT_TYPOGRAPHY.bodyFamily },
  body: { fontSize: 14, lineHeight: 20, marginTop: 4, fontFamily: FLOAT_TYPOGRAPHY.bodyFamily },
  input: { borderWidth: 1, borderRadius: FLOAT_RADII.sm, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 },
  textarea: { borderWidth: 1, borderRadius: FLOAT_RADII.sm, padding: 12, minHeight: 110, textAlignVertical: "top", fontSize: 13, marginTop: 8 },
});
