import "dart:ui" show Size;
import 'package:flutter_test/flutter_test.dart';
import 'package:medigo_web/main.dart';

void main() {
  for (final width in [320.0, 600.0, 1200.0]) {
    testWidgets('Home at width $width', (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = Size(width, 900);
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      await tester.pumpWidget(const MediGo());
      await tester.pump();
      expect(find.text('MediGo'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  }
}
