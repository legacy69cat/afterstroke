import 'package:flutter/material.dart';

class CognitivePage extends StatelessWidget {
  const CognitivePage({super.key});

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Память и внимание')),
    body: ListView(
      padding: const EdgeInsets.all(24),
      children: [
        Text(
          'Короткая тренировка',
          style: Theme.of(context).textTheme.headlineSmall
              ?.copyWith(fontWeight: FontWeight.w800),
        ),
        const SizedBox(height: 8),
        const Text(
          'Выберите одно задание. Жетоны помогают замечать регулярность, '
          'но не являются оценкой памяти.',
        ),
        const SizedBox(height: 20),
        _CognitiveTile(
          title: 'Запомни план',
          detail: 'Запомните и повторите три шага',
          icon: Icons.format_list_numbered,
          type: CognitiveGameType.plan,
        ),
        _CognitiveTile(
          title: 'Найди цель',
          detail: 'Нажимайте только на нужный символ',
          icon: Icons.center_focus_strong,
          type: CognitiveGameType.target,
        ),
        _CognitiveTile(
          title: 'Что изменилось?',
          detail: 'Найдите предмет, которого не было',
          icon: Icons.visibility_outlined,
          type: CognitiveGameType.change,
        ),
        _CognitiveTile(
          title: 'Собери день',
          detail: 'Расставьте дела в спокойном порядке',
          icon: Icons.event_note_outlined,
          type: CognitiveGameType.day,
        ),
      ],
    ),
  );
}

enum CognitiveGameType { plan, target, change, day }

class _CognitiveTile extends StatelessWidget {
  const _CognitiveTile({
    required this.title,
    required this.detail,
    required this.icon,
    required this.type,
  });

  final String title;
  final String detail;
  final IconData icon;
  final CognitiveGameType type;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: 12),
    child: ListTile(
      minVerticalPadding: 12,
      contentPadding: const EdgeInsets.all(16),
      tileColor: Theme.of(context).colorScheme.surfaceContainerHighest,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      leading: Icon(icon, size: 32),
      title: Text(title, style: Theme.of(context).textTheme.titleMedium),
      subtitle: Padding(
        padding: const EdgeInsets.only(top: 6),
        child: Text(detail),
      ),
      trailing: const Icon(Icons.chevron_right),
      onTap: () => Navigator.of(context).push(
        MaterialPageRoute<void>(builder: (_) => CognitiveGamePage(type: type)),
      ),
    ),
  );
}

class CognitiveGamePage extends StatefulWidget {
  const CognitiveGamePage({super.key, required this.type});
  final CognitiveGameType type;

  @override
  State<CognitiveGamePage> createState() => _CognitiveGamePageState();
}

class _CognitiveGamePageState extends State<CognitiveGamePage> {
  int tokens = 0;
  int round = 1;
  bool reveal = true;
  String message = 'Свой темп — это правильно.';
  final selectedSteps = <int>[];
  int targetIndex = 2;
  int dayProgress = 0;
  final dayOrder = <String>[
    'Выйти из дома',
    'Обуться',
    'Одеться',
    'Взять ключи',
  ];

  String get _title => switch (widget.type) {
    CognitiveGameType.plan => 'Запомни план',
    CognitiveGameType.target => 'Найди цель',
    CognitiveGameType.change => 'Что изменилось?',
    CognitiveGameType.day => 'Собери день',
  };

  String get _instruction => switch (widget.type) {
    CognitiveGameType.plan =>
      reveal
          ? 'Посмотрите на шаги. Когда будете готовы, скройте их.'
          : 'Нажмите шаги в том же порядке.',
    CognitiveGameType.target => 'Найдите круг среди других символов.',
    CognitiveGameType.change =>
      reveal
          ? 'Запомните предметы, затем покажите изменение.'
          : 'Какой предмет появился?',
    CognitiveGameType.day => 'Сборы на прогулку: одеться, обуться, взять ключи, выйти из дома. Выберите действия по порядку.',
  };

  void _award(String text) => setState(() {
    tokens++;
    round++;
    message = text;
  });

  void _pickPlanStep(int index) {
    if (reveal) return;
    final expected = selectedSteps.length;
    if (index != expected) {
      setState(() {
        selectedSteps.clear();
        message = 'Ничего страшного. Попробуйте ещё раз.';
      });
      return;
    }
    setState(() => selectedSteps.add(index));
    if (selectedSteps.length == 3) {
      _award('План восстановлен. +1 жетон');
      setState(() {
        selectedSteps.clear();
        reveal = true;
      });
    }
  }

  void _pickTarget(int index) {
    if (index == targetIndex) {
      _award('Цель найдена. +1 жетон');
      setState(() => targetIndex = (targetIndex + 3) % 6);
    } else {
      setState(() => message = 'Ищем только круг. Попробуйте ещё раз.');
    }
  }

  void _pickChange(int index) {
    if (reveal) {
      setState(() => reveal = false);
      return;
    }
    if (index == 3) {
      _award('Изменение найдено. +1 жетон');
      setState(() => reveal = true);
    } else {
      setState(() => message = 'Подсказка: появился один новый предмет.');
    }
  }

  void _pickDayStep(int index) {
    const expectedOrder = <String>[
      'Одеться',
      'Обуться',
      'Взять ключи',
      'Выйти из дома',
    ];
    if (dayOrder[index] != expectedOrder[dayProgress]) {
      setState(
        () => message = 'Попробуйте вспомнить, что обычно бывает раньше.',
      );
      return;
    }
    setState(() {
      final item = dayOrder.removeAt(index);
      dayProgress++;
      message = '«$item» — верно. Продолжайте.';
    });
    if (dayProgress == expectedOrder.length) {
      _award('Порядок собран. +1 жетон');
      setState(() {
        dayProgress = 0;
        dayOrder.addAll(['Выйти из дома', 'Обуться', 'Одеться', 'Взять ключи']);
      });
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text(_title)),
    body: SafeArea(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              'Жетоны: $tokens · Раунд $round',
              style: Theme.of(context).textTheme.titleLarge,
            ),
            const SizedBox(height: 8),
            Text(_instruction, style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: 16),
            Expanded(child: _gameField()),
            Semantics(
              liveRegion: true,
              child: Text(message, textAlign: TextAlign.center),
            ),
            const SizedBox(height: 8),
            TextButton.icon(
              onPressed: () => Navigator.pop(context),
              icon: const Icon(Icons.pause_circle_outline),
              label: const Text('Сделать паузу и выйти'),
            ),
          ],
        ),
      ),
    ),
  );

  Widget _gameField() => switch (widget.type) {
    CognitiveGameType.plan => _planField(),
    CognitiveGameType.target => _targetField(),
    CognitiveGameType.change => _changeField(),
    CognitiveGameType.day => _dayField(),
  };

  Widget _planField() {
    const steps = <(IconData, String)>[
      (Icons.book_outlined, 'Взять книгу'),
      (Icons.menu_book, 'Открыть книгу'),
      (Icons.bookmark_outline, 'Положить закладку'),
    ];
    return ListView(
      children: [
        if (reveal)
          FilledButton.tonalIcon(
            onPressed: () => setState(() {
              reveal = false;
              message = 'Теперь повторите три шага.';
            }),
            icon: const Icon(Icons.visibility_off_outlined),
            label: const Text('Скрыть шаги и начать'),
          ),
        const SizedBox(height: 12),
        for (final i in reveal ? [0, 1, 2] : [2, 0, 1])
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: FilledButton.tonalIcon(
              onPressed: reveal ? null : () => _pickPlanStep(i),
              icon: Icon(steps[i].$1),
              label: Text(reveal ? '${i + 1}. ${steps[i].$2}' : steps[i].$2),
            ),
          ),
      ],
    );
  }

  Widget _targetField() => GridView.builder(
    gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
      crossAxisCount: 2,
      mainAxisSpacing: 16,
      crossAxisSpacing: 16,
    ),
    itemCount: 6,
    itemBuilder: (context, index) => FilledButton.tonal(
      onPressed: () => _pickTarget(index),
      child: Icon(
        index == targetIndex ? Icons.circle_outlined : Icons.change_history,
        size: 54,
      ),
    ),
  );

  Widget _changeField() {
    const before = <IconData>[
      Icons.key_outlined,
      Icons.phone_outlined,
      Icons.book_outlined,
    ];
    const after = <IconData>[
      Icons.key_outlined,
      Icons.phone_outlined,
      Icons.book_outlined,
      Icons.favorite_outline,
    ];
    final items = reveal ? before : after;
    return Column(
      children: [
        if (reveal)
          FilledButton.tonalIcon(
            onPressed: () => _pickChange(0),
            icon: const Icon(Icons.visibility_off_outlined),
            label: const Text('Скрыть и показать изменение'),
          ),
        const SizedBox(height: 16),
        Wrap(
          alignment: WrapAlignment.center,
          spacing: 12,
          runSpacing: 12,
          children: List.generate(
            items.length,
            (index) => SizedBox(
              width: 112,
              height: 112,
              child: FilledButton.tonal(
                onPressed: reveal ? null : () => _pickChange(index),
                child: Icon(items[index], size: 46),
              ),
            ),
          ),
        ),
      ],
    );
  }

  Widget _dayField() => ListView.separated(
    itemCount: dayOrder.length,
    separatorBuilder: (_, _) => const SizedBox(height: 12),
    itemBuilder: (context, index) => FilledButton.tonalIcon(
      onPressed: () => _pickDayStep(index),
      icon: Text('${index + 1}', style: Theme.of(context).textTheme.titleLarge),
      label: Text(dayOrder[index]),
    ),
  );
}
