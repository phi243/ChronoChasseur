import React from 'react';
import { Modal as RNModal, View, TouchableOpacity, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '../theme/ThemeContext';

/** Fenêtre centrée, à toucher en dehors pour fermer. */
export default function Sheet({ visible, onClose, children, style, dismissable = true }: {
  visible: boolean; onClose: () => void; children: React.ReactNode; style?: StyleProp<ViewStyle>; dismissable?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <RNModal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          activeOpacity={1}
          onPress={dismissable ? onClose : undefined}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        />
        <View style={[styles.card, { backgroundColor: colors.background }, style]} accessibilityViewIsModal>{children}</View>
      </View>
    </RNModal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center', padding: 22 },
  card: { width: '100%', maxWidth: 400, maxHeight: '86%', borderRadius: 6, overflow: 'hidden' },
});
