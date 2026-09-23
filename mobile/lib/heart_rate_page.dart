import 'dart:async';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_blue_plus/flutter_blue_plus.dart';

class HeartRatePage extends StatefulWidget {
  const HeartRatePage({super.key});
  @override
  State<HeartRatePage> createState() => _HeartRatePageState();
}

class _HeartRatePageState extends State<HeartRatePage> {
  final Map<String, ScanResult> _devices = {};
  StreamSubscription<List<ScanResult>>? _scanSubscription;
  StreamSubscription<List<int>>? _heartSubscription;
  BluetoothDevice? _device;
  String _status =
      'Нажмите «Поиск устройств». Пульсометр должен быть рядом и включён.';
  int? _heartRate;
  bool _scanning = false;

  @override
  void initState() {
    super.initState();
    _scanSubscription = FlutterBluePlus.scanResults.listen((results) {
      if (!mounted) return;
      setState(() {
        for (final result in results) {
          _devices[result.device.remoteId.str] = result;
        }
      });
    });
  }

  Future<void> _scan() async {
    if (!await FlutterBluePlus.isSupported) {
      setState(
        () => _status = 'Bluetooth LE не поддерживается этим устройством.',
      );
      return;
    }
    setState(() {
      _scanning = true;
      _devices.clear();
      _status = 'Ищем пульсометры рядом…';
    });
    await FlutterBluePlus.startScan(
      timeout: const Duration(seconds: 8),
      withServices: [Guid('180D')],
    );
    if (mounted) {
      setState(() {
        _scanning = false;
        if (_devices.isEmpty) {
          _status = 'Пульсометры не найдены. Проверьте, что датчик включён.';
        }
      });
    }
  }

  Future<void> _connect(ScanResult result) async {
    try {
      setState(
        () => _status =
            'Подключаемся к ${result.device.platformName.isEmpty ? 'устройству' : result.device.platformName}…',
      );
      await result.device.connect(
        license: License.nonprofit,
        timeout: const Duration(seconds: 15),
      );
      final services = await result.device.discoverServices();
      final service = services.firstWhere((item) => item.uuid == Guid('180D'));
      final characteristic = service.characteristics.firstWhere(
        (item) => item.uuid == Guid('2A37'),
      );
      await characteristic.setNotifyValue(true);
      _heartSubscription = characteristic.onValueReceived.listen(_onHeartRate);
      setState(() {
        _device = result.device;
        _status = 'Подключено. Ожидаем пульс…';
      });
    } catch (_) {
      if (mounted) {
        setState(
          () => _status = 'Не удалось подключиться. Попробуйте ещё раз.',
        );
      }
    }
  }

  void _onHeartRate(List<int> value) {
    if (value.length < 2) return;
    final bytes = Uint8List.fromList(value);
    final is16Bit = bytes[0] & 0x01 != 0;
    final rate = is16Bit && bytes.length > 2
        ? bytes[1] | (bytes[2] << 8)
        : bytes[1];
    if (mounted) {
      setState(() {
        _heartRate = rate;
        _status = 'Пульс с подключённого датчика';
      });
    }
  }

  @override
  void dispose() {
    _scanSubscription?.cancel();
    _heartSubscription?.cancel();
    _device?.disconnect();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Пульсометр')),
    body: SafeArea(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              _heartRate?.toString() ?? '—',
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.displayLarge
                  ?.copyWith(fontWeight: FontWeight.w800),
            ),
            Text(
              _heartRate == null ? 'пульс пока не получен' : 'ударов в минуту',
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.titleMedium,
            ),
            const SizedBox(height: 20),
            Text(_status, textAlign: TextAlign.center),
            const SizedBox(height: 20),
            FilledButton.icon(
              onPressed: _scanning ? null : _scan,
              icon: const Icon(Icons.bluetooth_searching),
              label: Text(_scanning ? 'Ищем…' : 'Поиск устройств'),
            ),
            const SizedBox(height: 16),
            Expanded(
              child: ListView(
                children: _devices.values
                    .map(
                      (result) => ListTile(
                        title: Text(
                          result.device.platformName.isEmpty
                              ? 'Пульсометр без имени'
                              : result.device.platformName,
                        ),
                        subtitle: Text(result.device.remoteId.str),
                        trailing: const Icon(Icons.chevron_right),
                        onTap: () => _connect(result),
                      ),
                    )
                    .toList(),
              ),
            ),
            const Text(
              'Это тестовое отображение. При плохом самочувствии остановите занятие и обратитесь за помощью.',
              textAlign: TextAlign.center,
            ),
          ],
        ),
      ),
    ),
  );
}
