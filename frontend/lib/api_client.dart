import 'dart:convert';
import 'package:http/http.dart' as http;

class ApiClient {
  static const base = String.fromEnvironment('API_URL', defaultValue: 'http://localhost:3000');
  static Future<dynamic> request(String path, {String method = 'GET', Map<String, dynamic>? body}) async {
    final client = http.Client();
    try {
      final req = http.Request(method, Uri.parse('$base$path'));
      if (body != null) {
        req.headers['Content-Type'] = 'application/json';
        req.body = jsonEncode(body);
      }
      final response = await http.Response.fromStream(await client.send(req)).timeout(const Duration(seconds: 15));
      final data = response.body.isEmpty ? null : jsonDecode(response.body);
      if (response.statusCode >= 400) {
        throw Exception(data is Map ? data['message'] : 'Request failed');
      }
      return data;
    } finally {
      client.close();
    }
  }
  static Future<List<Map<String, dynamic>>> list(String path) async {
    final data = await request(path) as List;
    return data.map((item) => Map<String, dynamic>.from(item as Map)).toList();
  }
  static Future<Map<String, dynamic>> searchDoctors({String? specialty, String? serviceType, String? q, String sort = 'rating', int page = 1, int pageSize = 10}) async {
    // Probe the next page only when the current page is full.
    final params = {'page': '$page', 'limit': '$pageSize', 'sort': sort, if (specialty != null && specialty.isNotEmpty) 'specialty': specialty, if (q != null && q.isNotEmpty) 'search': q};
    final rows = await list('/doctors?${Uri(queryParameters: params).query}');
    bool hasNext = false;
    if (rows.length == pageSize) {
      final next = await list('/doctors?${Uri(queryParameters: {...params, 'page': '${page + 1}'}).query}');
      hasNext = next.isNotEmpty;
    }
    return {'items': rows, 'hasNext': hasNext};
  }
  static Future<void> askQuestion({required String specialty, required String title, required String description, required String age, required String gender}) async {
    final rows = await list('/specialties');
    final match = rows.firstWhere((s) => s['name'] == specialty);
    await request('/questions', method: 'POST', body: {'patientId': 900002, 'specialtyId': match['id'], 'question': '$title\n$description\nالعمر: $age — الجنس: $gender'});
  }
}
