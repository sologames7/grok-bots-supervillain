import Foundation

public protocol DashboardSource: Sendable {
    func fetch() async throws -> DashboardSnapshot
}

public enum DashboardSourceError: Error, Equatable {
    case invalidURL
    case badStatus(Int)
    case emptyBody
}
