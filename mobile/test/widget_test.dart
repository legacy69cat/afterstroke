import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:rehabbridge_mobile/main.dart';

void main() {
  testWidgets('phone layout shows the next rehabilitation action', (
    tester,
  ) async {
    await tester.pumpWidget(MaterialApp(home: const AppShell()));
    expect(find.text('Сегодня'), findsWidgets);
    expect(find.text('Начать занятие'), findsOneWidget);
  });

  testWidgets('starting movement session supports self-reported repetitions', (
    tester,
  ) async {
    await tester.pumpWidget(MaterialApp(home: const AppShell()));
    await tester.tap(find.text('Начать занятие'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Отметить повтор'));
    await tester.pump();
    expect(find.text('1'), findsOneWidget);
  });

  testWidgets('tablet layout uses a navigation rail', (tester) async {
    await tester.binding.setSurfaceSize(const Size(1024, 900));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    await tester.pumpWidget(MaterialApp(home: const AppShell()));
    expect(find.byType(NavigationRail), findsOneWidget);
    expect(find.byType(NavigationBar), findsNothing);
  });

  testWidgets('practice opens the four fine motor games', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(body: PracticeScreen(onStartSession: () {})),
      ),
    );

    await tester.tap(find.text('Мелкая моторика'));
    await tester.pumpAndSettle();

    expect(find.text('Ритм'), findsOneWidget);
    expect(find.text('Две точки'), findsOneWidget);
    expect(find.text('Щипок'), findsOneWidget);
    expect(find.text('Тропа'), findsOneWidget);
  });

  testWidgets('practice opens the four memory and attention games', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(body: PracticeScreen(onStartSession: () {})),
      ),
    );

    await tester.tap(find.text('Память и внимание'));
    await tester.pumpAndSettle();

    expect(find.text('Запомни план'), findsOneWidget);
    expect(find.text('Найди цель'), findsOneWidget);
    expect(find.text('Что изменилось?'), findsOneWidget);
    expect(find.text('Собери день'), findsOneWidget);
  });
}
