import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, TextInput, ActivityIndicator, ScrollView } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { ModalWrapper } from '../ui/ModalWrapper';
import { useTheme } from '../../hooks/useTheme';
import { useToast } from '../../context/ToastContext';
import { axiosClient } from '../../core/api/axiosClient';
import { ENDPOINTS } from '../../core/api/endpoints';

interface ReportPostModalProps {
  visible: boolean;
  postId: string | null;
  onClose: () => void;
  onReportSuccess?: () => void;
}

const REPORT_REASONS = [
  { id: 'spam', label: 'Spam or Misleading', icon: 'flag' },
  { id: 'inappropriate', label: 'Inappropriate Content', icon: 'warning' },
  { id: 'harassment', label: 'Harassment or Bullying', icon: 'person-off' },
  { id: 'misinformation', label: 'False Information', icon: 'info-outline' },
  { id: 'other', label: 'Other Issue', icon: 'more-horiz' },
];

export default function ReportPostModal({ visible, postId, onClose, onReportSuccess }: ReportPostModalProps) {
  const { isDark, colors } = useTheme();
  const { showSuccess, showError } = useToast();
  const [selectedReason, setSelectedReason] = useState<string>('spam');
  const [additionalDetails, setAdditionalDetails] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);

  const handleSubmitReport = async () => {
    if (!postId) return;
    setSubmitting(true);
    try {
      const reasonText = `${selectedReason.toUpperCase()}: ${additionalDetails.trim() || 'No additional details'}`;
      const response = await axiosClient.post(ENDPOINTS.POSTS.REPORT(postId), {
        reason: reasonText,
      });

      if (response.data?.success) {
        showSuccess('Report Submitted', 'Thank you. Our moderation team will review this post.');
        if (onReportSuccess) onReportSuccess();
        onClose();
        // Reset form
        setSelectedReason('spam');
        setAdditionalDetails('');
      } else {
        showError(response.data?.message || 'Failed to submit report');
      }
    } catch (err: any) {
      showError(err.response?.data?.message || err.message || 'Error submitting report');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalWrapper
      visible={visible}
      onClose={onClose}
      title="Report Post"
      position="bottom"
    >
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 20 }}>
        <Text style={[s.subTitle, { color: colors.textSecondary }]}>
          Why are you reporting this post?
        </Text>

        <View style={s.reasonsList}>
          {REPORT_REASONS.map((item) => {
            const isSelected = selectedReason === item.id;
            return (
              <TouchableOpacity
                key={item.id}
                style={[
                  s.reasonOption,
                  { backgroundColor: colors.subCardBg, borderColor: isSelected ? '#3b82f6' : colors.cardBorder },
                  isSelected && s.reasonOptionSelected,
                ]}
                onPress={() => setSelectedReason(item.id)}
                activeOpacity={0.7}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <MaterialIcons name={item.icon as any} size={20} color={isSelected ? '#3b82f6' : colors.textMuted} />
                  <Text style={[s.reasonText, { color: colors.textPrimary }, isSelected && { fontWeight: 'bold' }]}>
                    {item.label}
                  </Text>
                </View>
                <MaterialIcons
                  name={isSelected ? 'radio-button-checked' : 'radio-button-unchecked'}
                  size={20}
                  color={isSelected ? '#3b82f6' : colors.textMuted}
                />
              </TouchableOpacity>
            );
          })}
        </View>

        <Text style={[s.label, { color: colors.textPrimary }]}>Additional Details (Optional)</Text>
        <TextInput
          style={[
            s.input,
            { backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)', color: colors.textPrimary },
          ]}
          placeholder="Provide any context to help our moderation team..."
          placeholderTextColor={colors.textMuted}
          multiline
          numberOfLines={3}
          value={additionalDetails}
          onChangeText={setAdditionalDetails}
        />

        <View style={s.btnRow}>
          <TouchableOpacity style={s.cancelBtn} onPress={onClose} disabled={submitting}>
            <Text style={[s.cancelBtnText, { color: colors.textMuted }]}>Cancel</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[s.submitBtn, { backgroundColor: '#ef4444', opacity: submitting ? 0.7 : 1 }]}
            onPress={handleSubmitReport}
            disabled={submitting}
          >
            {submitting ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <Text style={s.submitBtnText}>Submit Report</Text>
            )}
          </TouchableOpacity>
        </View>
      </ScrollView>
    </ModalWrapper>
  );
}

const s = StyleSheet.create({
  subTitle: { fontSize: 14, marginBottom: 14 },
  reasonsList: { gap: 10, marginBottom: 16 },
  reasonOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  reasonOptionSelected: {
    backgroundColor: 'rgba(59, 130, 246, 0.12)',
  },
  reasonText: { fontSize: 14 },
  label: { fontSize: 13, fontWeight: '600', marginBottom: 8 },
  input: {
    padding: 12,
    borderRadius: 12,
    height: 80,
    textAlignVertical: 'top',
    fontSize: 14,
    marginBottom: 20,
  },
  btnRow: { flexDirection: 'row', justifyContent: 'flex-end', gap: 12 },
  cancelBtn: { paddingHorizontal: 16, paddingVertical: 12, borderRadius: 10 },
  cancelBtnText: { fontWeight: '600', fontSize: 14 },
  submitBtn: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  submitBtnText: { color: '#fff', fontWeight: 'bold', fontSize: 14 },
});
