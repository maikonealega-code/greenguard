import { Modal, StyleSheet, View } from 'react-native';
import TutorialContent, { markTutorialSeen } from './TutorialContent';

type TutorialModalProps = {
  visible: boolean;
  onClose: () => void;
};

/**
 * On-demand modal wrapper for the "App Guide" button on the Home screen.
 */
export default function TutorialModal({ visible, onClose }: TutorialModalProps) {
  const handleFinish = async () => {
    await markTutorialSeen();
    onClose();
  };

  return (
    <Modal
      visible={visible}
      animationType="fade"
      transparent={true}
      onRequestClose={handleFinish}
    >
      <View style={styles.overlay}>
        <TutorialContent mode="modal" onFinish={handleFinish} />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(18, 36, 25, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
});
