#!/usr/bin/env perl
# Cross-language search benchmark port (Perl 5, core only).
#
# Reads the same generated workload (records.tsv + queries.tsv) as the other
# language ports and runs the identical scoring/ranking hot path.
use strict;
use warnings;
use Time::HiRes qw(time);

my %FUNCTION_WORDS = map { $_ => 1 } qw(
  loader line-item payout sankey forecast conversation contact receipt order-confirmation
  testimonial timeline comparison toast command accordion breadcrumb dropdown picker carousel
  player map progress spinner gallery itinerary suggestion credit stacked cta theme-switch
  toggle password-reset invite upload permission-denied change-plan subscription order-tracking
  booking dashboard login invoice table pricing faq sidebar checkout onboarding setting calendar
  form navigation footer hero chart payment transfer order-summary workspace inbox issue-detail
  project-management pipeline otp audit-log workflow kanban signup invoice-list empty-state
  file-manager date-picker date-range-picker search-result
);

my %SYNONYMS = (
  elegant => ['luxury'], premium => ['luxury'], luxurious => ['luxury'], exclusive => ['luxury'],
  upscale => ['luxury'], clean => ['minimal'], minimalist => ['minimal'], minimalistic => ['minimal'],
  simple => ['minimal'], frosted => ['glassmorphism'], glass => ['glassmorphism'], glow => ['neon-glow'],
  '3d' => ['3d-render'], render => ['3d-render'], noise => ['grain-texture'], grain => ['grain-texture'],
  grainy => ['grain-texture'], saas => ['productivity', 'developer-tool', 'ai-product'],
  portfolio => ['agency'], studio => ['agency'], shop => ['ecommerce'], store => ['ecommerce'],
  commerce => ['ecommerce'], fashion => ['ecommerce'], finance => ['fintech'], bank => ['banking'],
  banking => ['bank'], web3 => ['crypto'], blockchain => ['crypto'], ai => ['ai-product'],
  dev => ['developer-tool'], developer => ['developer-tool'], devtool => ['developer-tool', 'developer'],
  graph => ['data-viz', 'chart'], landing => ['website', 'landing-page'], typography => ['type'],
  font => ['type'], serif => ['serif-type'], mono => ['mono-type'], monospace => ['mono-type'],
  animation => ['motion'], animated => ['motion'], moving => ['motion'], interior => ['architecture'],
  bento => ['bento-grid'], scifi => ['futuristic'], 'sci-fi' => ['futuristic'], techy => ['futuristic'],
  vintage => ['retro'], y2k => ['retro'], fun => ['playful'], colorful => ['playful'],
  colourful => ['playful'], moody => ['cinematic'], atmospheric => ['cinematic'],
  photo => ['photography'], photos => ['photography'], illustrated => ['illustration'], doodle => ['hand-drawn'],
);

my %LABEL_ONLY_EXTRA = map { $_ => 1 } qw(
  restaurant magazine analytics data bank banking transaction transactions support billing
);

use constant {
  S_NONE => 0, S_VIEWPORT => 1, S_THEME => 2, S_LOGIN => 3, S_CHAT => 4, S_KIND => 5,
  S_FILE_MANAGER => 6, S_INVOICE_LIST => 7, S_WHITE => 8, S_ANIMATED => 9, S_MOTION => 10,
  S_DASHBOARD => 11,
};

sub singular {
  my ($token) = @_;
  return $token if length($token) <= 3 || $token !~ /s$/ || $token =~ /ss$/ || $token =~ /as$/;
  return substr($token, 0, length($token) - 1);
}

sub describe {
  my ($term) = @_;
  my $key = singular($term);
  my $special = S_NONE;
  if ($term eq 'mobile' || $term eq 'desktop') { $special = S_VIEWPORT; }
  elsif ($term eq 'dark' || $term eq 'light') { $special = S_THEME; }
  elsif ($term eq 'login') { $special = S_LOGIN; }
  elsif ($term eq 'chat' || $term eq 'message') { $special = S_CHAT; }
  elsif ($term eq 'map' || $term eq 'website' || $term eq 'hero' || $term eq 'footer' || $term eq 'pricing') { $special = S_KIND; }
  elsif ($term eq 'file-manager') { $special = S_FILE_MANAGER; }
  elsif ($term eq 'invoice-list') { $special = S_INVOICE_LIST; }
  elsif ($term eq 'white') { $special = S_WHITE; }
  elsif ($term eq 'animated' || $term eq 'animation') { $special = S_ANIMATED; }
  elsif ($term eq 'motion') { $special = S_MOTION; }
  elsif ($term eq 'dashboard' || $term eq 'dashboards') { $special = S_DASHBOARD; }
  my $label_only = $special == S_NONE && ($FUNCTION_WORDS{$key} || $LABEL_ONLY_EXTRA{$term}) ? 1 : 0;
  return {
    term => $term, singular => $key, synonyms => ($SYNONYMS{$key} || []),
    label_only => $label_only, special => $special,
  };
}

sub has_vocab {
  my ($set, $desc) = @_;
  return 1 if $set->{ $desc->{term} } || $set->{ $desc->{singular} };
  for my $alt (@{ $desc->{synonyms} }) {
    return 1 if $set->{$alt};
  }
  return 0;
}

sub matches {
  my ($rec, $desc) = @_;
  my $special = $desc->{special};
  my $term = $desc->{term};
  return has_vocab($desc->{label_only} ? $rec->{labels} : $rec->{words}, $desc) if $special == S_NONE;
  return ($rec->{viewport} eq $term) ? 1 : 0 if $special == S_VIEWPORT;
  return ($rec->{theme} eq $term) ? 1 : 0 if $special == S_THEME;
  return ($rec->{login_tag} || $rec->{kind} eq 'login') ? 1 : 0 if $special == S_LOGIN;
  return ($rec->{labels}{chat} || $rec->{labels}{message}) ? 1 : 0 if $special == S_CHAT;
  return ($rec->{kind} eq $term) ? 1 : 0 if $special == S_KIND;
  return ($rec->{labels}{'file-manager'} || $rec->{labels}{'file-management'}) ? 1 : 0 if $special == S_FILE_MANAGER;
  return ($rec->{labels}{invoice} && $rec->{labels}{list}) ? 1 : 0 if $special == S_INVOICE_LIST;
  return ($rec->{theme} eq 'light' && $rec->{words}{white}) ? 1 : 0 if $special == S_WHITE;
  return $rec->{motion} ? 1 : 0 if $special == S_ANIMATED;
  return ($rec->{motion} || $rec->{words}{motion}) ? 1 : 0 if $special == S_MOTION;
  return ($rec->{kind} eq 'dashboard' || ($rec->{kind} eq 'interface' && $rec->{labels}{dashboard})) ? 1 : 0 if $special == S_DASHBOARD;
  return 0;
}

sub to_set {
  my ($value) = @_;
  my %set;
  return \%set if !defined($value) || $value eq '';
  $set{$_} = 1 for split /\x1f/, $value;
  return \%set;
}

sub split_words {
  my ($value) = @_;
  return [] if !defined($value) || $value eq '';
  my @words = grep { length($_) } split / /, $value;
  return \@words;
}

sub load_workload {
  my ($workload) = @_;
  open(my $fh, '<:raw', "$workload/records.tsv") or die "records.tsv: $!";
  local $/;
  my $raw = <$fh>;
  close $fh;
  my @records;
  for my $line (split /\n/, $raw) {
    next unless length $line;
    my @c = split /\t/, $line, -1;
    die "records.tsv: expected 15 columns, got " . scalar(@c) unless @c == 15;
    push @records, {
      id => $c[0], norm_title => $c[1], lower_title => $c[2], kind => $c[3], viewport => $c[4],
      theme => $c[5], motion => ($c[6] eq '1' ? 1 : 0), selection => $c[7],
      quality => ($c[8] eq '' ? 50 : int($c[8])), source_id => $c[9], login_tag => ($c[10] eq '1' ? 1 : 0),
      tags_lower => to_set($c[11]), labels => to_set($c[12]), words => to_set($c[13]), primary => to_set($c[14]),
    };
  }
  open($fh, '<:raw', "$workload/queries.tsv") or die "queries.tsv: $!";
  $raw = <$fh>;
  close $fh;
  my @queries;
  for my $line (split /\n/, $raw) {
    next unless length $line;
    my @c = split /\t/, $line, -1;
    die "queries.tsv: expected 8 columns, got " . scalar(@c) unless @c == 8;
    my $terms = split_words($c[3]);
    my @descs = map { describe($_) } @$terms;
    my %index_of;
    for my $i (0 .. $#$terms) { $index_of{ $terms->[$i] } = $i; }
    my $excluded = [ map { describe($_) } @{ split_words($c[4]) } ];
    my @subject = grep { defined } map { $index_of{$_} } @{ split_words($c[6]) };
    my @required = map { exists $index_of{$_} ? $index_of{$_} : -1 } @{ split_words($c[7]) };
    push @queries, {
      normalized => $c[2], terms => $terms, term_descs => \@descs, excluded_descs => $excluded,
      phrase => $c[5], subject_idx => \@subject, required_idx => \@required,
    };
  }
  return (\@records, \@queries);
}

sub evaluate_query {
  my ($q, $records) = @_;
  my @out;
  my $terms = $q->{terms};
  my $descs = $q->{term_descs};
  my $term_count = scalar(@$terms);
  my $excluded = $q->{excluded_descs};
  my $required = $q->{required_idx};
  my $subject = $q->{subject_idx};
  for my $rec (@$records) {
    my $skip = 0;
    for my $desc (@$excluded) {
      if (matches($rec, $desc)) { $skip = 1; last; }
    }
    next if $skip;
    my $rank;
    if ($rec->{id} eq $q->{normalized} || ($term_count == 1 && $rec->{kind} eq $terms->[0]) || $rec->{lower_title} eq $q->{normalized}) {
      $rank = 0;
    } elsif ($term_count == 0) {
      if (@$excluded || $q->{normalized} eq '') { $rank = 0; }
      elsif (index($rec->{lower_title}, $q->{normalized}) >= 0) { $rank = 1; }
      else { next; }
    } else {
      my @hits;
      my %hit;
      for my $i (0 .. $term_count - 1) {
        if (matches($rec, $descs->[$i])) { push @hits, $i; $hit{$i} = 1; }
      }
      my $ok = 1;
      for my $idx (@$required) {
        if ($idx < 0 || !$hit{$idx}) { $ok = 0; last; }
      }
      next unless $ok;
      if (@$subject) {
        my $found = 0;
        for my $idx (@$subject) { if ($hit{$idx}) { $found = 1; last; } }
        next unless $found;
      }
      my $missing = $term_count - scalar(@hits);
      next if $missing > int($term_count / 2);
      my $primary_hits = 0;
      for my $idx (@hits) {
        my $term = $terms->[$idx];
        next if $term eq 'dark' || $term eq 'light' || $term eq 'mobile' || $term eq 'desktop';
        $primary_hits++ if has_vocab($rec->{primary}, $descs->[$idx]);
      }
      if ($missing) {
        $rank = 3 + $missing + (scalar(@hits) - $primary_hits) / $term_count;
      } elsif ($rec->{lower_title} eq $q->{phrase}) {
        $rank = 0;
      } elsif (index($rec->{lower_title}, $q->{phrase}) >= 0 || $rec->{tags_lower}{ $q->{phrase} }) {
        $rank = 1;
      } else {
        $rank = 2 + (scalar(@hits) - $primary_hits) / scalar(@hits);
      }
    }
    my $tier = $rec->{selection} eq 'featured' ? 0 : ($rec->{selection} eq '' ? 1 : 2);
    my $score = int($rank * 1000 + 0.5) + $tier * 100 + (100 - $rec->{quality});
    push @out, [$score, $rec];
  }
  @out = sort {
    $a->[0] <=> $b->[0]
      || $a->[1]{norm_title} cmp $b->[1]{norm_title}
      || $a->[1]{id} cmp $b->[1]{id}
  } @out;
  if ($q->{normalized} ne '') {
    my %seen;
    for my $entry (@out) {
      my $rec = $entry->[1];
      my $source = $rec->{source_id} ne '' ? $rec->{source_id} : $rec->{id};
      $entry->[0] += 100000 if $seen{$source};
      $seen{$source} = 1;
    }
    @out = sort {
      $a->[0] <=> $b->[0]
        || $a->[1]{norm_title} cmp $b->[1]{norm_title}
        || $a->[1]{id} cmp $b->[1]{id}
    } @out;
  }
  my @top = @out > 6 ? @out[0 .. 5] : @out;
  my $ids = join(',', map { $_->[1]{id} } @top);
  return scalar(@out) . ':' . $ids;
}

sub fnv1a {
  my ($lines) = @_;
  my $hash = 2166136261;
  for my $line (@$lines) {
    for my $byte (unpack('C*', "$line\n")) {
      $hash = (($hash ^ $byte) * 16777619) % 4294967296;
    }
  }
  return sprintf('%08x', $hash);
}

sub percentile {
  my ($sorted, $fraction) = @_;
  return 0 if !@$sorted;
  my $index = int($fraction * scalar(@$sorted) + 0.999999) - 1;
  $index = 0 if $index < 0;
  $index = $#$sorted if $index > $#$sorted;
  return $sorted->[$index];
}

my $workload = '';
my $iters = 2;
my $repeat = 3;
for my $arg (@ARGV) {
  if ($arg =~ /^--workload=(.*)$/) { $workload = $1; }
  elsif ($arg =~ /^--iters=(\d+)$/) { $iters = $1 > 1 ? $1 : 1; }
  elsif ($arg =~ /^--repeat=(\d+)$/) { $repeat = $1 >= 1 ? $1 : 3; }
}
die "Pass --workload=<dir>\n" unless $workload;

my $load_start = time();
my ($records, $queries) = load_workload($workload);
my $load_ms = (time() - $load_start) * 1000.0;

my $cold_start = time();
my @expected = map { evaluate_query($_, $records) } @$queries;
my $cold_ms = (time() - $cold_start) * 1000.0;

my @samples;
my $deterministic = 1;
for (1 .. $iters) {
  for my $i (0 .. $#$queries) {
    my $start = time();
    my $result = '';
    for (1 .. $repeat) {
      $result = evaluate_query($queries->[$i], $records);
    }
    push @samples, (time() - $start) * 1000.0 / $repeat;
    $deterministic = 0 if $result ne $expected[$i];
  }
}
my $warm_total = 0;
$warm_total += $_ for @samples;
my @ordered = sort { $a <=> $b } @samples;
my $mean = @samples ? $warm_total / scalar(@samples) : 0;
my $min = @ordered ? $ordered[0] : 0;
my $max = @ordered ? $ordered[-1] : 0;
my $p50 = percentile(\@ordered, 0.5);
my $p95 = percentile(\@ordered, 0.95);
my $qps = $warm_total > 0 ? (scalar(@samples) / $warm_total * 1000.0) : 0;
my $results_json = join(',', map { "\"$_\"" } @expected);
printf(
  "{\"language\":\"Perl\",\"loadMs\":%.3f,\"records\":%d,\"queries\":%d,\"iters\":%d,\"coldMeanMs\":%.3f,\"meanMs\":%.3f,\"p50Ms\":%.3f,\"p95Ms\":%.3f,\"minMs\":%.3f,\"maxMs\":%.3f,\"warmTotalMs\":%.3f,\"qps\":%.3f,\"deterministic\":%s,\"digest\":\"%s\",\"results\":[%s]}\n",
  $load_ms, scalar(@$records), scalar(@$queries), $iters,
  $cold_ms / (scalar(@$queries) || 1), $mean, $p50, $p95, $min, $max, $warm_total, $qps,
  ($deterministic ? 'true' : 'false'), fnv1a(\@expected), $results_json
);
