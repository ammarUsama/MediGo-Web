import 'package:flutter/material.dart';
import 'api_client.dart';

class ManagementPage extends StatefulWidget {
  final bool doctors;
  const ManagementPage({super.key, required this.doctors});
  @override
  State<ManagementPage> createState() => _ManagementPageState();
}

class _ManagementPageState extends State<ManagementPage> {
  String get path => widget.doctors ? '/doctors' : '/specialties';
  late Future<List<Map<String, dynamic>>> rows;
  bool busy = false;
  final selected = <int>{};

  @override
  void initState() {
    super.initState();
    rows = ApiClient.list(path);
  }

  Future<void> change(String url, String method, [Map<String, dynamic>? body]) async {
    setState(() => busy = true);
    try {
      await ApiClient.request(url, method: method, body: body);
      if (mounted) setState(() { rows = ApiClient.list(path); selected.clear(); });
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString().replaceFirst('Exception: ', ''))));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> edit([Map<String, dynamic>? row]) async {
    setState(() => busy = true);
    List<Map<String, dynamic>> specialties = [];
    try {
      if (widget.doctors) specialties = await ApiClient.list('/specialties');
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString().replaceFirst('Exception: ', ''))));
      return;
    } finally {
      if (mounted) setState(() => busy = false);
    }
    if (!mounted) return;
    final data = await showDialog<Map<String, dynamic>>(context: context, builder: (_) => EditRecordDialog(doctors: widget.doctors, row: row, specialties: specialties));
    if (data == null || !mounted) return;
    await change(row == null ? path : '$path/${row['id']}', row == null ? 'POST' : 'PATCH', data);
  }

  Future<void> bulkMove() async {
    if (selected.isEmpty || busy) return;
    setState(() => busy = true);
    try {
      final specialties = await ApiClient.list('/specialties');
      if (!mounted) return;
      final target = await showDialog<String>(context: context, builder: (context) => SimpleDialog(
        title: Text('نقل ${selected.length} أطباء إلى تخصص'),
        children: [for (final s in specialties) SimpleDialogOption(onPressed: () => Navigator.pop(context, s['name'].toString()), child: Text(s['name'].toString()))],
      ));
      if (!mounted || target == null) return;
      final yes = await showDialog<bool>(context: context, builder: (context) => AlertDialog(title: const Text('تأكيد النقل الجماعي'), content: Text('نقل ${selected.length} أطباء إلى $target؟'), actions: [TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('إلغاء')), FilledButton(onPressed: () => Navigator.pop(context, true), child: const Text('تأكيد'))]));
      if (yes == true && mounted) await change('/doctors/bulk-specialty', 'PATCH', {'ids': selected.toList(), 'specialty': target});
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString().replaceFirst('Exception: ', ''))));
    } finally { if (mounted) setState(() => busy = false); }
  }

  Future<void> remove(Map<String, dynamic> row) async {
    final yes = await showDialog<bool>(context: context, builder: (context) => AlertDialog(
      title: const Text('تأكيد الحذف'), content: Text('حذف ${row['name']}؟'),
      actions: [TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('إلغاء')), TextButton(onPressed: () => Navigator.pop(context, true), child: const Text('حذف'))],
    ));
    if (yes == true && mounted) await change('$path/${row['id']}', 'DELETE');
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text(widget.doctors ? 'إدارة الأطباء' : 'إدارة التخصصات')),
    body: Center(child: ConstrainedBox(constraints: const BoxConstraints(maxWidth: 900), child: Column(children: [
      const Padding(padding: EdgeInsets.all(12), child: Text('إدارة تجريبية محلية فقط')),
      FilledButton.icon(onPressed: busy ? null : () => edit(), icon: const Icon(Icons.add), label: const Text('إضافة')),
      if (widget.doctors) TextButton(onPressed: busy || selected.isEmpty ? null : bulkMove, child: Text('نقل جماعي (${selected.length})')),
      if (busy) const LinearProgressIndicator(),
      Expanded(child: FutureBuilder<List<Map<String, dynamic>>>(future: rows, builder: (_, s) {
        if (s.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
        if (s.hasError) return Center(child: Text('${s.error}'));
        final items = s.data ?? [];
        if (items.isEmpty) return const Center(child: Text('لا توجد بيانات'));
        return ListView.builder(padding: const EdgeInsets.all(12), itemCount: items.length, itemBuilder: (_, i) {
          final row = items[i];
          return Card(child: Padding(padding: const EdgeInsets.all(12), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            if (widget.doctors) CheckboxListTile(value: selected.contains(row['id']), title: const Text('تحديد للنقل الجماعي'), onChanged: busy ? null : (v) => setState(() { if (v == true) { if (selected.length < 100) selected.add(row['id'] as int); } else { selected.remove(row['id']); } })),
            Text('${row['name']}', style: Theme.of(context).textTheme.titleMedium),
            if (widget.doctors) Text('${row['specialty']}'),
            Wrap(children: [TextButton(onPressed: busy ? null : () => edit(row), child: const Text('تعديل')), TextButton(onPressed: busy ? null : () => remove(row), child: const Text('حذف'))]),
          ])));
        });
      })),
    ]))),
  );
}

class EditRecordDialog extends StatefulWidget {
  final bool doctors;
  final Map<String, dynamic>? row;
  final List<Map<String, dynamic>> specialties;
  const EditRecordDialog({super.key, required this.doctors, required this.row, required this.specialties});
  @override
  State<EditRecordDialog> createState() => _EditRecordDialogState();
}
class _EditRecordDialogState extends State<EditRecordDialog> {
  final form = GlobalKey<FormState>();
  late TextEditingController name;
  String? specialty;
  @override
  void initState() {
    super.initState();
    name = TextEditingController(text: widget.row?['name']?.toString() ?? '');
    final old = widget.row?['specialty']?.toString();
    if (widget.specialties.any((s) => s['name'] == old)) specialty = old;
  }
  @override
  void dispose() { name.dispose(); super.dispose(); }
  @override
  Widget build(BuildContext context) => AlertDialog(
    title: Text(widget.row == null ? 'إضافة' : 'تعديل'),
    content: SingleChildScrollView(child: Form(key: form, child: Column(mainAxisSize: MainAxisSize.min, children: [
      TextFormField(controller: name, maxLength: 150, decoration: const InputDecoration(labelText: 'الاسم'), validator: (v) => v == null || v.trim().isEmpty ? 'أدخل الاسم' : null),
      if (widget.doctors) DropdownButtonFormField<String>(isExpanded: true, initialValue: specialty, decoration: const InputDecoration(labelText: 'التخصص'), items: [for (final s in widget.specialties) DropdownMenuItem(value: s['name'].toString(), child: Text(s['name'].toString(), overflow: TextOverflow.ellipsis))], onChanged: (v) => setState(() => specialty = v), validator: (v) => v == null ? 'اختر تخصصاً' : null),
    ]))),
    actions: [TextButton(onPressed: () => Navigator.pop(context), child: const Text('إلغاء')), FilledButton(onPressed: () { if (form.currentState!.validate()) Navigator.pop(context, {'name': name.text.trim(), if (widget.doctors) 'specialty': specialty}); }, child: const Text('حفظ'))],
  );
}
