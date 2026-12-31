import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

public struct HTTPSource: DashboardSource {
    public var url: URL
    public var token: String?
    public var session: URLSession
    public var clock: any Clock

    public init(
        url: URL,
        token: String? = nil,
        session: URLSession = HTTPSource.makeSession(),
        clock: any Clock = SystemClock()
    ) {
        self.url = url
        self.token = token
        self.session = session
        self.clock = clock
    }

    public static func makeSession() -> URLSession {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.waitsForConnectivity = true
        configuration.timeoutIntervalForRequest = 30
        configuration.timeoutIntervalForResource = 90
        configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
        configuration.urlCache = nil
        configuration.httpCookieStorage = nil
        return URLSession(configuration: configuration)
    }

    public func fetch() async throws -> DashboardSnapshot {
        var request = URLRequest(url: url)
        request.httpMethod = "GET"
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if let token, !token.isEmpty {
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }

        let (data, response) = try await session.data(for: request)
        if let http = response as? HTTPURLResponse, !(200...299).contains(http.statusCode) {
            throw DashboardSourceError.badStatus(http.statusCode)
        }
        guard !data.isEmpty else { throw DashboardSourceError.emptyBody }
        return DashboardDecoding.decodeSnapshot(from: data, fetchedAt: clock.now())
    }
}
