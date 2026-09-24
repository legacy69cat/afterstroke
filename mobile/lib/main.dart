import 'package:flutter/material.dart';

import 'camera_preview_page.dart';
import 'login_page.dart';
import 'heart_rate_page.dart';
import 'fine_motor_page.dart';
import 'cognitive_page.dart';
import 'local_store.dart';
import 'communication_page.dart';
import 'help_page.dart';
import 'wellbeing_page.dart';
import 'medication_page.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await LocalStore.instance.load();
  runApp(const RehabBridgeApp());
}

class RehabBridgeApp extends StatelessWidget {
  const RehabBridgeApp({super.key});

  @override
  Widget build(BuildContext context) {
    final light = ColorScheme.fromSeed(
      seedColor: const Color(0xFF075E55),
      brightness: Brightness.light,
      contrastLevel: 0.35,
    );
    final dark = ColorScheme.fromSeed(
      seedColor: const Color(0xFF74D9C7),
      brightness: Brightness.dark,
      contrastLevel: 0.35,
    );
    return MaterialApp(
      title: 'RehabBridge',
      debugShowCheckedModeBanner: false,
      theme: _theme(light),
      darkTheme: _theme(dark),
      builder: (context, child) => ListenableBuilder(
        listenable: LocalStore.instance,
        builder: (context, _) => MediaQuery(
          data: MediaQuery.of(context).copyWith(
            textScaler: TextScaler.linear(
              MediaQuery.textScalerOf(context).scale(1) *
                  LocalStore.instance.textScale,
            ),
          ),
          child: child!,
        ),
      ),
      home: LocalStore.instance.configured
          ? const LoginPage()
          : const _FirstReadingSetup(),
    );
  }

  ThemeData _theme(ColorScheme scheme) => ThemeData(
    useMaterial3: true,
    colorScheme: scheme,
    scaffoldBackgroundColor: scheme.surface,
    navigationBarTheme: NavigationBarThemeData(
      height: 80,
      labelTextStyle: WidgetStatePropertyAll(
        TextStyle(
          fontSize: 14,
          fontWeight: FontWeight.w700,
          color: scheme.onSurface,
        ),
      ),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        minimumSize: const Size.fromHeight(56),
        textStyle: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700),
      ),
    ),
  );
}

class AppShell extends StatefulWidget {
  const AppShell({super.key});

  @override
  State<AppShell> createState() => _AppShellState();
}

class _AppShellState extends State<AppShell> {
  int _currentIndex = 0;

  void _openSession() => Navigator.of(context).push(
    MaterialPageRoute<void>(builder: (_) => const MovementSessionScreen()),
  );

  @override
  Widget build(BuildContext context) {
    const destinations = <NavigationDestination>[
      NavigationDestination(
        icon: Icon(Icons.today_outlined),
        selectedIcon: Icon(Icons.today),
        label: 'Сегодня',
      ),
      NavigationDestination(
        icon: Icon(Icons.accessibility_new_outlined),
        selectedIcon: Icon(Icons.accessibility_new),
        label: 'Практика',
      ),
      NavigationDestination(
        icon: Icon(Icons.auto_graph_outlined),
        selectedIcon: Icon(Icons.auto_graph),
        label: 'Дневник',
      ),
      NavigationDestination(
        icon: Icon(Icons.person_outline),
        selectedIcon: Icon(Icons.person),
        label: 'Профиль',
      ),
    ];
    final pages = <Widget>[
      TodayScreen(onStartSession: _openSession),
      PracticeScreen(onStartSession: _openSession),
      const JournalScreen(),
      const ProfileScreen(),
    ];
    return LayoutBuilder(
      builder: (context, constraints) {
        final expanded = constraints.maxWidth >= 720;
        final wide = constraints.maxWidth >= 1024;
        final content = SafeArea(
          top: !expanded,
          bottom: !expanded,
          child: IndexedStack(index: _currentIndex, children: pages),
        );
        if (!expanded) {
          return Scaffold(
            body: content,
            bottomNavigationBar: NavigationBar(
              selectedIndex: _currentIndex,
              destinations: destinations,
              onDestinationSelected: (index) =>
                  setState(() => _currentIndex = index),
            ),
          );
        }
        return Scaffold(
          body: SafeArea(
            child: Row(
              children: [
                NavigationRail(
                  extended: wide,
                  minWidth: 80,
                  minExtendedWidth: 224,
                  labelType: wide ? null : NavigationRailLabelType.all,
                  selectedIndex: _currentIndex,
                  onDestinationSelected: (index) =>
                      setState(() => _currentIndex = index),
                  leading: Padding(
                    padding: const EdgeInsets.fromLTRB(12, 16, 12, 24),
                    child: wide
                        ? const _BrandMark(withName: true)
                        : const Tooltip(
                            message: 'RehabBridge',
                            child: _BrandMark(),
                          ),
                  ),
                  destinations: destinations
                      .map(
                        (item) => NavigationRailDestination(
                          icon: item.icon,
                          selectedIcon: item.selectedIcon,
                          label: Text(item.label),
                        ),
                      )
                      .toList(),
                ),
                const VerticalDivider(width: 1),
                Expanded(child: content),
              ],
            ),
          ),
        );
      },
    );
  }
}

class _BrandMark extends StatelessWidget {
  const _BrandMark({this.withName = false});
  final bool withName;

  @override
  Widget build(BuildContext context) {
    final color = Theme.of(context).colorScheme.primary;
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(Icons.favorite_rounded, color: color, size: 30),
        if (withName) ...[
          const SizedBox(width: 10),
          Text(
            'RehabBridge',
            style: Theme.of(context).textTheme.titleLarge
                ?.copyWith(fontWeight: FontWeight.w800),
          ),
        ],
      ],
    );
  }
}

class TodayScreen extends StatelessWidget {
  const TodayScreen({super.key, required this.onStartSession});
  final VoidCallback onStartSession;

  @override
  Widget build(BuildContext context) => _PageFrame(
    title: 'Сегодня',
    child: LayoutBuilder(
      builder: (context, constraints) {
        final routine = _RoutinePanel(onStartSession: onStartSession);
        final wellbeing = const _WellbeingPanel();
        if (constraints.maxWidth >= 900) {
          return Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(flex: 6, child: routine),
              const SizedBox(width: 24),
              Expanded(flex: 5, child: wellbeing),
            ],
          );
        }
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [routine, const SizedBox(height: 24), wellbeing],
        );
      },
    ),
  );
}

class _RoutinePanel extends StatelessWidget {
  const _RoutinePanel({required this.onStartSession});
  final VoidCallback onStartSession;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Container(
      padding: const EdgeInsets.all(24),
      decoration: BoxDecoration(
        color: colors.primaryContainer,
        borderRadius: BorderRadius.circular(16),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(
            Icons.accessibility_new,
            size: 40,
            color: colors.onPrimaryContainer,
          ),
          const SizedBox(height: 16),
          Text(
            'Мягкая тренировка руки',
            style: Theme.of(context).textTheme.headlineSmall
                ?.copyWith(fontWeight: FontWeight.w800),
          ),
          const SizedBox(height: 8),
          Text(
            '10 минут · в удобном темпе',
            style: Theme.of(context).textTheme.titleMedium,
          ),
          const SizedBox(height: 24),
          FilledButton.icon(
            onPressed: onStartSession,
            icon: const Icon(Icons.play_arrow_rounded),
            label: const Text('Начать занятие'),
          ),
          const SizedBox(height: 12),
          OutlinedButton.icon(
            onPressed: () => Navigator.push(
              context,
              MaterialPageRoute<void>(builder: (_) => const HelpPage()),
            ),
            icon: const Icon(Icons.phone_outlined),
            label: const Text('Связаться с близким'),
          ),
          const SizedBox(height: 12),
          Text(
            'Остановитесь, если стало больно или трудно. Результат вы отмечаете сами.',
            style: Theme.of(context).textTheme.bodyMedium,
          ),
        ],
      ),
    );
  }
}

class _WellbeingPanel extends StatelessWidget {
  const _WellbeingPanel();

  @override
  Widget build(BuildContext context) => Semantics(
    label: 'Самочувствие на сегодня',
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          'Перед началом',
          style: Theme.of(context).textTheme.titleLarge
              ?.copyWith(fontWeight: FontWeight.w800),
        ),
        const SizedBox(height: 8),
        const Text(
          'Отметьте только то, что хотите. Это не медицинское измерение.',
        ),
        OutlinedButton(
          onPressed: () => Navigator.push(
            context,
            MaterialPageRoute<void>(builder: (_) => const WellbeingPage()),
          ),
          child: const Text('Записать самочувствие'),
        ),
        const SizedBox(height: 16),
        const _StatusRow(
          icon: Icons.water_drop_outlined,
          label: 'Давление',
          value: 'Не записано',
        ),
        const Divider(height: 28),
        const _StatusRow(
          icon: Icons.bedtime_outlined,
          label: 'Сон',
          value: 'Не записано',
        ),
        const Divider(height: 28),
        ListTile(
          leading: const Icon(Icons.medication_outlined),
          title: const Text('Мои лекарства'),
          trailing: const Icon(Icons.chevron_right),
          onTap: () => Navigator.push(
            context,
            MaterialPageRoute<void>(builder: (_) => const MedicationPage()),
          ),
        ),
      ],
    ),
  );
}

class _StatusRow extends StatelessWidget {
  const _StatusRow({
    required this.icon,
    required this.label,
    required this.value,
  });
  final IconData icon;
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) => Row(
    children: [
      Icon(icon, size: 28),
      const SizedBox(width: 16),
      Expanded(
        child: Text(label, style: Theme.of(context).textTheme.titleMedium),
      ),
      Text(value, style: Theme.of(context).textTheme.bodyLarge),
    ],
  );
}

class PracticeScreen extends StatelessWidget {
  const PracticeScreen({super.key, required this.onStartSession});
  final VoidCallback onStartSession;

  @override
  Widget build(BuildContext context) => _PageFrame(
    title: 'Практика',
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          'Выберите одно занятие',
          style: Theme.of(context).textTheme.titleLarge
              ?.copyWith(fontWeight: FontWeight.w800),
        ),
        const SizedBox(height: 16),
        _ExerciseTile(
          title: 'Движение руки вперёд',
          detail: '10 минут · ручной счёт повторов',
          icon: Icons.accessibility_new,
          onTap: onStartSession,
        ),
        const SizedBox(height: 12),
        _ExerciseTile(
          title: 'Мелкая моторика',
          detail: 'Ритм, две точки, щипок и обводка',
          icon: Icons.touch_app,
          onTap: () => Navigator.of(context).push(
            MaterialPageRoute<void>(builder: (_) => const FineMotorPage()),
          ),
        ),
        const SizedBox(height: 12),
        _ExerciseTile(
          title: 'Память и внимание',
          detail: 'План дня, поиск цели, изменения и порядок дел',
          icon: Icons.psychology_outlined,
          onTap: () => Navigator.of(context).push(
            MaterialPageRoute<void>(builder: (_) => const CognitivePage()),
          ),
        ),
        const SizedBox(height: 12),
        _ExerciseTile(
          title: 'Чтение вслух',
          detail: 'Послушайте и повторите фразы',
          icon: Icons.record_voice_over_outlined,
          onTap: () => Navigator.push(
            context,
            MaterialPageRoute<void>(
              builder: (_) => const CommunicationPage(practice: true),
            ),
          ),
        ),
        const SizedBox(height: 12),
        _ExerciseTile(
          title: 'Карточки общения',
          detail: 'Еда, вода, помощь и другие просьбы',
          icon: Icons.chat_bubble_outline,
          onTap: () => Navigator.push(
            context,
            MaterialPageRoute<void>(builder: (_) => const CommunicationPage()),
          ),
        ),
      ],
    ),
  );
}

class _ExerciseTile extends StatelessWidget {
  const _ExerciseTile({
    required this.title,
    required this.detail,
    required this.icon,
    this.onTap,
  });
  final String title;
  final String detail;
  final IconData icon;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) => ListTile(
    contentPadding: const EdgeInsets.all(16),
    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
    tileColor: Theme.of(context).colorScheme.surfaceContainerHighest,
    leading: Icon(icon, size: 32),
    title: Text(
      title,
      style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w800),
    ),
    subtitle: Padding(
      padding: const EdgeInsets.only(top: 6),
      child: Text(detail),
    ),
    trailing: Icon(onTap == null ? Icons.lock_outline : Icons.chevron_right),
    minVerticalPadding: 12,
    onTap: onTap,
  );
}

class JournalScreen extends StatelessWidget {
  const JournalScreen({super.key});
  @override
  Widget build(BuildContext context) => _PageFrame(
    title: 'Дневник',
    child: ListenableBuilder(
      listenable: LocalStore.instance,
      builder: (context, _) {
        final entries = LocalStore.instance.sessions.reversed.toList();
        final health = LocalStore.instance.wellbeing.reversed.toList();
        if (entries.isEmpty && health.isEmpty) {
          return const Text('Пока нет сохранённых записей.');
        }
        return Column(
          children: [
            for (final entry in health)
              ListTile(
                title: const Text('Самочувствие'),
                subtitle: Text(
                  '${DateTime.parse(entry['at'] as String).toLocal().toString().split('.').first}\nДавление: ${entry['systolic'] ?? '—'}/${entry['diastolic'] ?? '—'}; сон: ${entry['sleep'] ?? '—'} ч; настроение: ${entry['mood'] ?? '—'}',
                ),
              ),
            for (final entry in entries)
              ListTile(
                title: Text(entry['title'] as String),
                subtitle: Text(
                  '${DateTime.parse(entry['at'] as String).toLocal().toString().split('.').first}\n${entry['repetitions']} повторов — отмечено вами',
                ),
                isThreeLine: true,
              ),
          ],
        );
      },
    ),
  );
}

class ProfileScreen extends StatelessWidget {
  const ProfileScreen({super.key});
  @override
  Widget build(BuildContext context) => _PageFrame(
    title: 'Профиль',
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          'Настройки доступности',
          style: Theme.of(context).textTheme.titleLarge
              ?.copyWith(fontWeight: FontWeight.w800),
        ),
        const SizedBox(height: 16),
        ListTile(
          leading: const Icon(Icons.format_size),
          title: const Text('Размер текста'),
          trailing: const Icon(Icons.chevron_right),
          onTap: () => Navigator.push(
            context,
            MaterialPageRoute<void>(builder: (_) => const ReadingSettings()),
          ),
        ),
        const Divider(height: 28),
        const _StatusRow(
          icon: Icons.volume_up_outlined,
          label: 'Озвучивать инструкции',
          value: 'Скоро',
        ),
      ],
    ),
  );
}

class _PageFrame extends StatelessWidget {
  const _PageFrame({required this.title, required this.child});
  final String title;
  final Widget child;

  @override
  Widget build(BuildContext context) => SingleChildScrollView(
    padding: const EdgeInsets.fromLTRB(24, 28, 24, 40),
    child: Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 1180),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              title,
              style: Theme.of(context).textTheme.displaySmall
                  ?.copyWith(fontWeight: FontWeight.w800),
            ),
            const SizedBox(height: 28),
            child,
          ],
        ),
      ),
    ),
  );
}

class MovementSessionScreen extends StatefulWidget {
  const MovementSessionScreen({super.key});
  @override
  State<MovementSessionScreen> createState() => _MovementSessionScreenState();
}

class _MovementSessionScreenState extends State<MovementSessionScreen> {
  int _repetitions = 0;
  bool _paused = false;
  bool _saving = false;

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Движение руки вперёд')),
    body: SafeArea(
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 720),
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: SingleChildScrollView(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    'Поднимите руку вперёд так, как вам удобно.',
                    style: Theme.of(context).textTheme.headlineSmall
                        ?.copyWith(fontWeight: FontWeight.w800),
                  ),
                  const SizedBox(height: 12),
                  const Text(
                    'Не спешите. Остановитесь, если почувствовали боль или необычную усталость.',
                  ),
                  const SizedBox(height: 24),
                  Semantics(
                    liveRegion: true,
                    label: 'Повторы: $_repetitions',
                    child: Text(
                      '$_repetitions',
                      textAlign: TextAlign.center,
                      style: Theme.of(context).textTheme.displayLarge
                          ?.copyWith(fontWeight: FontWeight.w800),
                    ),
                  ),
                  Text(
                    'повторов отмечено вами',
                    textAlign: TextAlign.center,
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                  const SizedBox(height: 24),
                  OutlinedButton.icon(
                    onPressed: () => Navigator.of(context).push(
                      MaterialPageRoute<void>(
                        builder: (_) => const HeartRatePage(),
                      ),
                    ),
                    icon: const Icon(Icons.favorite_outline),
                    label: const Text('Подключить пульсометр'),
                    style: OutlinedButton.styleFrom(
                      minimumSize: const Size.fromHeight(56),
                    ),
                  ),
                  const SizedBox(height: 12),
                  OutlinedButton.icon(
                    onPressed: () => Navigator.of(context).push(
                      MaterialPageRoute<void>(
                        builder: (_) => const CameraPreviewPage(),
                      ),
                    ),
                    icon: const Icon(Icons.videocam_outlined),
                    label: const Text('Включить камеру'),
                    style: OutlinedButton.styleFrom(
                      minimumSize: const Size.fromHeight(56),
                    ),
                  ),
                  const SizedBox(height: 12),
                  FilledButton.icon(
                    onPressed: _paused
                        ? null
                        : () => setState(() => _repetitions += 1),
                    icon: const Icon(Icons.add),
                    label: const Text('Отметить повтор'),
                  ),
                  const SizedBox(height: 12),
                  OutlinedButton.icon(
                    onPressed: () => setState(() => _paused = !_paused),
                    icon: Icon(_paused ? Icons.play_arrow : Icons.pause),
                    label: Text(_paused ? 'Продолжить' : 'Пауза'),
                    style: OutlinedButton.styleFrom(
                      minimumSize: const Size.fromHeight(56),
                      textStyle: const TextStyle(
                        fontSize: 18,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  TextButton.icon(
                    onPressed: () => Navigator.of(context).pop(),
                    icon: const Icon(Icons.stop_circle_outlined),
                    label: const Text('Завершить без сохранения'),
                  ),
                  FilledButton.icon(
                    onPressed: _saving || _repetitions == 0
                        ? null
                        : () async {
                            setState(() => _saving = true);
                            try {
                              await LocalStore.instance.saveSession(
                                'Движение руки вперёд',
                                _repetitions,
                              );
                              if (context.mounted) Navigator.pop(context);
                            } catch (_) {
                              if (context.mounted) {
                                ScaffoldMessenger.of(context).showSnackBar(
                                  const SnackBar(
                                    content: Text(
                                      'Не удалось сохранить. Повторите попытку.',
                                    ),
                                  ),
                                );
                              }
                            } finally {
                              if (mounted) setState(() => _saving = false);
                            }
                          },
                    icon: const Icon(Icons.save_outlined),
                    label: const Text('Сохранить занятие'),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    ),
  );
}

class _FirstReadingSetup extends StatelessWidget {
  const _FirstReadingSetup();
  @override
  Widget build(BuildContext context) => ReadingSettings(
    onDone: () => Navigator.pushReplacement(
      context,
      MaterialPageRoute<void>(builder: (_) => const LoginPage()),
    ),
  );
}
