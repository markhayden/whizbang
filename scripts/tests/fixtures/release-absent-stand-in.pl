# The stand-in of `whizbang play --store <folder> --no-open --stdin-quit --port 0` for
# scripts/tests/test-release-absent.sh: it listens on a free port of 127.0.0.1, prints the
# address with a token, answers `/` with a page under a content security policy and
# `/api/hello` as the real host's guard does (401 without the token, 403 to another
# site's Origin), and ends when its input does. Started as
# `perl release-absent-stand-in.pl <kind>`; a kind names what it does wrong:
# `foreign-200` and `foreign-401` answer another site's Origin with the token so,
# `tokenless-200` answers a call without the token, `no-policy` serves the page without
# its policy.
use strict;
use warnings;
use IO::Socket::INET;
use IO::Select;

my ($kind) = @ARGV;
my $token = 'cd' x 32;
my $listen = IO::Socket::INET->new(LocalAddr => '127.0.0.1', LocalPort => 0, Listen => 8, ReuseAddr => 1)
  or die "cannot listen: $!\n";
my $port = $listen->sockport;
$| = 1;
print "http://127.0.0.1:$port/#k=$token\n";
my $select = IO::Select->new($listen, \*STDIN);
while (1) {
  for my $ready ($select->can_read) {
    if ($ready == $listen) {
      my $client = $listen->accept or next;
      my $head = '';
      while (my $line = <$client>) {
        $head .= $line;
        last if $line eq "\r\n";
      }
      my ($path) = $head =~ m{^GET (\S+) };
      my ($status, $type, $body, $more) = (404, 'application/json', '{"error":"no such route"}', '');
      if (defined $path && $path eq '/') {
        ($status, $type, $body) = (200, 'text/html', "<!doctype html>\n");
        $more = "Content-Security-Policy: default-src 'self'\r\n" unless $kind eq 'no-policy';
      } elsif (defined $path && $path eq '/api/hello') {
        my $tokened = $head =~ /^Authorization: Bearer \Q$token\E\r$/mi;
        my $foreign = $head =~ /^Origin: (\S+)\r$/mi && $1 ne "http://127.0.0.1:$port";
        if (!$tokened) {
          $status = $kind eq 'tokenless-200' ? 200 : 401;
        } elsif ($foreign) {
          $status = $kind eq 'foreign-200' ? 200 : $kind eq 'foreign-401' ? 401 : 403;
        } else {
          $status = 200;
        }
        $body = $status == 200 ? '{"name":"whizbang"}' : '{"error":"refused"}';
      }
      print $client "HTTP/1.1 $status X\r\nContent-Type: $type\r\nContent-Length: " . length($body)
        . "\r\nConnection: close\r\n$more\r\n$body";
      close $client;
    } else {
      my $read = sysread(STDIN, my $buffer, 4096);
      next if $read;
      exit 0;
    }
  }
}
