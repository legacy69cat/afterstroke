import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:rehabbridge_mobile/local_store.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  test(
    'settings, sessions and wellbeing survive a fresh store instance',
    () async {
      SharedPreferences.setMockInitialValues({});
      final first = LocalStore();
      await first.load();
      expect(first.configured, false);
      await first.configure(1.6);
      await first.saveSession('Движение руки', 4);
      await first.saveWellbeing({
        'systolic': 120,
        'diastolic': 80,
        'sleep': 7.5,
        'mood': 'Обычное',
      });
      final restored = LocalStore();
      await restored.load();
      expect(restored.textScale, 1.6);
      expect(restored.configured, true);
      expect(restored.sessions.single['repetitions'], 4);
      expect(restored.wellbeing.single['sleep'], 7.5);
    },
  );
}
